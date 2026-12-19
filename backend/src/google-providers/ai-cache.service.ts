import { Injectable } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import type { Prisma } from '../generated/prisma/client';

@Injectable()
export class AiCacheService {
  constructor(private readonly db: DatabaseService) {}

  key(namespace: string, input: unknown) {
    return createHash('sha256')
      .update(JSON.stringify({ namespace, input }))
      .digest('hex');
  }

  async get<T>(key: string): Promise<T | null> {
    const record = await this.db.publicResearchAiCache.findUnique({
      where: { key },
    });

    if (!record || record.expiresAt <= new Date()) return null;

    return record.result as unknown as T;
  }

  async set(
    key: string,
    model: string,
    result: Prisma.InputJsonValue,
    ttlHours: number,
  ) {
    const expiresAt = new Date(Date.now() + ttlHours * 3600000);

    return this.db.publicResearchAiCache.upsert({
      where: { key },
      create: { key, model, result, expiresAt },
      update: { model, result, expiresAt },
    });
  }

  async list(model: string) {
    return this.db.publicResearchAiCache.findMany({
      where: { model, expiresAt: { gt: new Date() } },
      select: { key: true, result: true },
    });
  }

  async cleanup() {
    return this.db.publicResearchAiCache.deleteMany({
      where: { expiresAt: { lte: new Date() } },
    });
  }
}
