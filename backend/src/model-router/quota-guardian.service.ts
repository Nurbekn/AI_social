import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type {
  ModelProvider,
  ProviderName,
  ProviderRegistration,
} from './provider.types';
import { quotaConfig } from './quota.config';

@Injectable()
export class QuotaGuardianService {
  constructor(private readonly db: DatabaseService) {}

  async reserve(
    provider: Omit<ProviderRegistration, 'adapter'> & {
      adapter: { name: string; readQuota?: ModelProvider['readQuota'] };
    },
  ): Promise<boolean> {
    if (!provider.enabled || !provider.fundingVerified) return false;
    if (provider.funding !== 'subscription' && provider.funding !== 'free')
      return false;
    if (provider.adapter.name === 'gemini') return true;
    const cap = provider.maxRequestsPerHour;
    if (!Number.isSafeInteger(cap) || cap <= 0) return false;

    const quota = await provider.adapter.readQuota?.();
    if (
      provider.adapter.readQuota &&
      (!quota?.length ||
        quota.some(
          (window) =>
            !Number.isFinite(window.resetAt) ||
            window.resetAt <= Date.now() ||
            !Number.isFinite(window.remainingPercent) ||
            window.remainingPercent > 100 ||
            window.remainingPercent <=
              quotaConfig.ownerReservePercent + window.requestPercent ||
            !Number.isFinite(window.requestPercent) ||
            window.requestPercent < 0,
        ))
    )
      return false;

    const name = provider.adapter.name;
    const count = await this.db.$executeRaw`
      INSERT INTO "ProviderQuota" ("provider", "requests")
      VALUES (${name}, ARRAY[timezone('UTC', CURRENT_TIMESTAMP)::timestamp])
      ON CONFLICT ("provider") DO UPDATE
      SET "requests" = ARRAY(
        SELECT request FROM unnest("ProviderQuota"."requests") AS usage(request)
        WHERE request > timezone('UTC', CURRENT_TIMESTAMP) - interval '1 hour'
      ) || timezone('UTC', CURRENT_TIMESTAMP)::timestamp
      WHERE ("ProviderQuota"."cooldownUntil" IS NULL OR
        "ProviderQuota"."cooldownUntil" <= timezone('UTC', CURRENT_TIMESTAMP))
        AND (SELECT count(*) FROM unnest("ProviderQuota"."requests") AS usage(request)
          WHERE request > timezone('UTC', CURRENT_TIMESTAMP) - interval '1 hour') < ${cap}
    `;
    return count === 1;
  }

  async setCooldown(
    name: ProviderName,
    minutes: number,
    resetAt?: number,
  ): Promise<void> {
    const now = Date.now();
    const until = new Date(
      resetAt && resetAt > now ? resetAt : now + minutes * 60_000,
    );
    await this.db.$executeRaw`
      INSERT INTO "ProviderQuota" ("provider", "cooldownUntil") VALUES (${name}, ${until})
      ON CONFLICT ("provider") DO UPDATE SET "cooldownUntil" =
        GREATEST("ProviderQuota"."cooldownUntil", EXCLUDED."cooldownUntil")
    `;
  }
}
