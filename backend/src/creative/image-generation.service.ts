import { Inject, Injectable } from '@nestjs/common';
import { QuotaGuardianService } from '../model-router/quota-guardian.service';
import type {
  FundingType,
  ModelProvider,
} from '../model-router/provider.types';

export const IMAGE_PROVIDERS = Symbol('IMAGE_PROVIDERS');

export interface ImageProvider {
  name: string;
  model: string;
  localFallback?: boolean;
  entitlement(): Promise<{
    funding: FundingType;
    verified: boolean;
    paidOveragePossible: boolean;
    maxRequestsPerHour: number;
  }>;
  readQuota?: ModelProvider['readQuota'];
  generate(input: {
    prompt: string;
    width: number;
    height: number;
    requestId: string;
    signal: AbortSignal;
  }): Promise<Buffer>;
}

@Injectable()
export class ImageGenerationService {
  constructor(
    @Inject(IMAGE_PROVIDERS)
    private readonly adapters: readonly ImageProvider[],
    private readonly quota: QuotaGuardianService,
  ) {}

  get localFallbackAvailable() {
    return this.adapters.some((adapter) => adapter.localFallback === true);
  }

  async eligible(model?: string) {
    const preferred = this.adapters.filter(adapter => !model || adapter.model === model).sort(
      (a, b) =>
        Number(b.model.startsWith('gpt-image-')) -
        Number(a.model.startsWith('gpt-image-')),
    );
    for (const adapter of preferred) {
      try {
        const grant = await adapter.entitlement();
        if (
          grant.verified === true &&
          grant.paidOveragePossible === false &&
          ['subscription', 'free'].includes(grant.funding) &&
          Number.isSafeInteger(grant.maxRequestsPerHour) &&
          grant.maxRequestsPerHour > 0
        )
          return { adapter, ...grant };
      } catch {
        // An unverifiable entitlement is unavailable.
      }
    }
    return null;
  }

  reserve(
    registration: NonNullable<
      Awaited<ReturnType<ImageGenerationService['eligible']>>
    >,
  ) {
    return this.quota.reserve({
      enabled: true,
      fundingVerified: registration.verified,
      funding: registration.funding,
      maxRequestsPerHour: registration.maxRequestsPerHour,
      adapter: {
        name: 'image:' + registration.adapter.name,
        readQuota: registration.adapter.readQuota?.bind(registration.adapter),
      },
    });
  }
}
