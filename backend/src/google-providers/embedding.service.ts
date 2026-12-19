import { Injectable } from '@nestjs/common';
import { GeminiService } from './gemini.service';
import { ModelQuotaService } from './model-quota.service';
import { AiCacheService } from './ai-cache.service';

const DIMENSIONS = 768;

const MODELS = [
  { id: 'gemini-embedding-2', quota: 'embedding2' },
  { id: 'gemini-embedding-001', quota: 'embedding1' },
] as const;

export type Embedding = {
  model: string;
  values: number[];
};

export function cosineSimilarity(a: Embedding, b: Embedding): number | null {
  if (
    a.model !== b.model ||
    a.values.length !== DIMENSIONS ||
    b.values.length !== DIMENSIONS
  ) return null;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < DIMENSIONS; i++) {
    const x = a.values[i];
    const y = b.values[i];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }

  if (!normA || !normB) return null;
  return Math.max(-1, Math.min(1, dot / Math.sqrt(normA * normB)));
}

@Injectable()
export class EmbeddingService {
  constructor(
    private readonly gemini: GeminiService,
    private readonly quota: ModelQuotaService,
    private readonly cache: AiCacheService,
  ) {}

  async embedPublicArticle(title: string, summary: string): Promise<Embedding | null> {
    if (
      !this.gemini.fundingVerified ||
      process.env.ENABLE_GOOGLE_EMBEDDINGS !== 'true'
    ) return null;

    const allowed = new Set(
      (process.env.GEMINI_FREE_EMBEDDING_MODELS ?? '')
        .split(',').map(value => value.trim()).filter(Boolean),
    );

    const content = [title.slice(0, 250), summary.slice(0, 1000)].join('\n');

    for (const model of MODELS) {
      if (!allowed.has(model.id)) continue;

      const text = model.quota === 'embedding2'
        ? `task: sentence similarity | query: ${content}`
        : content;
      const body = {
        content: { parts: [{ text }] },
        outputDimensionality: DIMENSIONS,
        ...(model.quota === 'embedding1'
          ? { taskType: 'SEMANTIC_SIMILARITY' }
          : {}),
      };
      const key = this.cache.key('public-article-embedding-v1', {
        model: model.id,
        body,
      });
      const cached = await this.cache.get<Embedding>(key);

      if (
        cached?.model === model.id &&
        Array.isArray(cached.values) &&
        cached.values.length === DIMENSIONS &&
        cached.values.every(Number.isFinite)
      ) return cached;

      const estimatedTokens = Buffer.byteLength(JSON.stringify(body), 'utf8') + 256;
      if (!(await this.quota.reserve(model.quota, estimatedTokens))) continue;

      try {
        const response = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${model.id}:embedContent`,
          {
            method: 'POST',
            headers: {
              'x-goog-api-key': process.env.GEMINI_API_KEY!,
              'Content-Type': 'application/json',
            },
            redirect: 'error',
            signal: AbortSignal.timeout(15000),
            body: JSON.stringify(body),
          },
        );

        if (response.status === 429) {
          await this.quota.cooldown(model.quota, response.headers.get('retry-after'));
          return null;
        }
        if (!response.ok) return null;

        const data = await response.json() as { embedding?: { values?: number[] } };
        const values = data.embedding?.values;
        if (
          !Array.isArray(values) ||
          values.length !== DIMENSIONS ||
          !values.every(Number.isFinite)
        ) return null;

        const result = { model: model.id, values };
        await this.cache.set(key, model.id, result, 24 * 30);
        return result;
      } catch {
        return null;
      }
    }

    return null;
  }
}
