import { Injectable, Inject, Logger } from '@nestjs/common';
import { MODEL_PROVIDERS } from './provider.types';
import type {
  ModelRequest,
  ProviderName,
  ProviderRegistration,
} from './provider.types';
import { QuotaGuardianService } from './quota-guardian.service';

@Injectable()
export class ModelRouterService {
  private readonly logger = new Logger(ModelRouterService.name);
  private readonly activeRequests = new Map<string, number>();
  constructor(
    @Inject(MODEL_PROVIDERS)
    private readonly providers: ProviderRegistration[],
    private readonly quota: QuotaGuardianService,
  ) {}

  configuration() {
    return this.providers.map(
      ({ adapter, enabled, funding, fundingVerified, maxRequestsPerHour }) => ({
        provider: adapter.name,
        enabled,
        funding,
        fundingVerified,
        maxRequestsPerHour:
          adapter.name === 'gemini' ? null : maxRequestsPerHour,
        modelQuotaManaged: adapter.name === 'gemini',
        observableReserve: !!adapter.readQuota,
      }),
    );
  }

  activeRequestCount(agentId: string): number {
    return this.activeRequests.get(agentId) ?? 0;
  }

  async generate(request: ModelRequest) {
    const id = request.activityAgentId;
    if (id) this.activeRequests.set(id, this.activeRequestCount(id) + 1);
    try {
      return await this.generateInternal(request);
    } finally {
      if (id) {
        const remaining = this.activeRequestCount(id) - 1;
        if (remaining <= 0) this.activeRequests.delete(id);
        else this.activeRequests.set(id, remaining);
      }
    }
  }

  private async generateInternal(request: ModelRequest) {
    if (request.preference === 'auto' && request.modelId) {
      return {
        status: 'deferred' as const,
        reason: 'MODEL_REQUIRES_EXPLICIT_PROVIDER',
      };
    }
    const order: ProviderName[] =
      request.preference === 'auto' ? ['gemini', 'gpt'] : [request.preference];

    let unavailable: string | undefined;
    for (const name of order) {
      const provider = this.providers.find(
        (item) => item.adapter.name === name,
      );
      if (!provider?.enabled || !provider.fundingVerified) continue;

      try {
        if (provider.adapter.isReady && !(await provider.adapter.isReady()))
          continue;
        if (!(await this.quota.reserve(provider))) continue;
        const result = await provider.adapter.generate({
          ...request,
          preference: name,
          task: request.task ?? 'writing',
          allowModelFallback: request.preference === 'auto',
          modelId: request.modelId,
        });
        if (result.status === 'success') return { ...result, provider: name };
        if (result.status === 'local_budget_exhausted') {
          continue;
        }
        if (result.status === 'quota_exceeded') {
          if (name !== 'gemini') await this.quota.setCooldown(name, 15, result.resetAt);
          continue;
        }
        if (result.status === 'unavailable') {
          unavailable ??= result.reason ?? 'PROVIDER_UNAVAILABLE';
          if (name !== 'gemini') await this.quota.setCooldown(name, 5);
          continue;
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        this.logger.warn(`Provider ${name} failed with unexpected error: ${message}`);
        unavailable ??= 'PROVIDER_UNAVAILABLE';
        if (name !== 'gemini') {
          await this.quota.setCooldown(name, 5).catch(() => undefined);
        }
        continue;
      }
    }

    return {
      status: 'deferred' as const,
      reason: unavailable ?? 'NO_ELIGIBLE_PROVIDER',
    };
  }
}
