import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

import {
  GOOGLE_LIMITS,
  type GoogleQuotaKey,
} from './model-quota.config';

type UsageEvent = {
  at: number;
  tokens: number;
};

type QuotaRow = {
  day: string;
  dailyRequests: number;
  minuteEvents: UsageEvent[];
  cooldownUntil: Date | null;
};

function pacificDay() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Los_Angeles',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

@Injectable()
export class ModelQuotaService {
  constructor(private readonly db: DatabaseService) {}

  private budget(model: GoogleQuotaKey) {
    return { ...GOOGLE_LIMITS[model] };
  }

  async reserve(
    model: GoogleQuotaKey,
    inputTokens: number,
  ): Promise<boolean> {
    if (
      !Object.hasOwn(GOOGLE_LIMITS, model) ||
      !Number.isSafeInteger(inputTokens) ||
      inputTokens <= 0
    ) {
      return false;
    }

    const limit = this.budget(model);

    if (
      limit.rpm < 1 ||
      limit.rpd < 1 ||
      inputTokens > limit.tpm
    ) {
      return false;
    }

    return this.db.$transaction(async tx => {
      await tx.$executeRaw`
        INSERT INTO "GoogleModelQuota" ("model", "day")
        VALUES (${model}, ${pacificDay()})
        ON CONFLICT ("model") DO NOTHING
      `;

      const [row] = await tx.$queryRaw<QuotaRow[]>`
        SELECT
          "day",
          "dailyRequests",
          "minuteEvents",
          "cooldownUntil"
        FROM "GoogleModelQuota"
        WHERE "model" = ${model}
        FOR UPDATE
      `;

      if (!row) return false;

      const now = Date.now();
      const day = pacificDay();

      if (
        row.cooldownUntil &&
        row.cooldownUntil.getTime() > now
      ) {
        return false;
      }

      const events = row.minuteEvents.filter(
        event => event.at > now - 60000
      );

      const dailyRequests =
        row.day === day ? row.dailyRequests : 0;

      const minuteTokens = events.reduce(
        (total, event) => total + event.tokens,
        0
      );

      if (
        dailyRequests >= limit.rpd ||
        events.length >= limit.rpm ||
        minuteTokens + inputTokens > limit.tpm
      ) {
        return false;
      }

      events.push({
        at: now,
        tokens: inputTokens,
      });

      await tx.$executeRaw`
        UPDATE "GoogleModelQuota"
        SET
          "day" = ${day},
          "dailyRequests" = ${dailyRequests + 1},
          "minuteEvents" =
            ${JSON.stringify(events)}::jsonb
        WHERE "model" = ${model}
      `;

      return true;
    });
  }

  async status() {
    const rows = await this.db.googleModelQuota.findMany();
    const now = Date.now();
    const day = pacificDay();

    return (
      Object.keys(GOOGLE_LIMITS) as GoogleQuotaKey[]
    ).map(model => {
      const row = rows.find(item => item.model === model);

      const events = (
        row?.minuteEvents as unknown as UsageEvent[] ?? []
      ).filter(event => event.at > now - 60000);

      const used = {
        rpm: events.length,
        tpm: events.reduce(
          (sum, event) => sum + event.tokens,
          0,
        ),
        rpd: row?.day === day ? row.dailyRequests : 0,
      };

      const budget = this.budget(model);

      return {
        model,
        limits: GOOGLE_LIMITS[model],
        budget,
        used,

        remaining: {
          rpm: Math.max(0, budget.rpm - used.rpm),
          tpm: Math.max(0, budget.tpm - used.tpm),
          rpd: Math.max(0, budget.rpd - used.rpd),
        },

        cooldownUntil: row?.cooldownUntil ?? null,
        source: 'local-reservations',
      };
    });
  }

  async isCoolingDown(model: GoogleQuotaKey) {
    const row = await this.db.googleModelQuota.findUnique({
      where: { model },
      select: { cooldownUntil: true },
    });
    return (row?.cooldownUntil?.getTime() ?? 0) > Date.now();
  }

  async cooldown(
    model: GoogleQuotaKey,
    retryAfter: string | null,
  ) {
    const now = Date.now();
    const resetAt =
      retryAfter && /^\d+$/.test(retryAfter)
        ? now + Number(retryAfter) * 1000
        : Date.parse(retryAfter ?? '');

    const cooldownUntil = new Date(
      Number.isFinite(resetAt) && resetAt > now
        ? resetAt
        : now + 15 * 60 * 1000,
    );

    await this.db.$executeRaw`
      INSERT INTO "GoogleModelQuota" ("model", "day", "cooldownUntil")
      VALUES (${model}, ${pacificDay()}, ${cooldownUntil})
      ON CONFLICT ("model") DO UPDATE SET "cooldownUntil" =
        GREATEST("GoogleModelQuota"."cooldownUntil", EXCLUDED."cooldownUntil")
    `;
  }
}
