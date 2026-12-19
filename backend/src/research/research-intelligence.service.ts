import { Injectable } from '@nestjs/common';
import { DecisionService } from '../google-providers/decision.service';
import { recommendArticle } from '../google-providers/decision-policy';
import {
  EmbeddingService,
  cosineSimilarity,
  type Embedding,
} from '../google-providers/embedding.service';
import { AiCacheService } from '../google-providers/ai-cache.service';
import { DatabaseService } from '../database/database.service';

type Evaluation = NonNullable<
  Awaited<ReturnType<DecisionService['evaluatePublicArticle']>>
>;

type Article = {
  id: string;
  title: string;
  summary: string;
  publishedAt: string | null;
};

type IndexedEmbedding = {
  kind: 'public-article-embedding-index';
  id: string;
  embedding: Embedding;
};

@Injectable()
export class ResearchIntelligenceService {
  constructor(
    private readonly db: DatabaseService,
    private readonly decisions: DecisionService,
    private readonly embeddings: EmbeddingService,
    private readonly cache: AiCacheService,
  ) {}

  private async canRun() {
    const policy = await this.db.automationPolicy.findUnique({
      where: { id: 'owner' },
    });
    return Boolean(
      policy?.setupCompleted &&
      !policy.officePaused &&
      !policy.emergencyStop,
    );
  }

  async enrich<T extends Article>(articles: T[], topics: string[]) {
    if (!(await this.canRun())) return articles;

    const enriched: Array<T & {
      decision?: {
        model: string;
        recommendation: string;
        relevance: number;
        usefulness: number;
      };
      relatedArticles?: Array<{ id: string; similarity: number }>;
    }> = [];

    for (const article of articles.slice(0, 5)) {
      if (!(await this.canRun())) {
        enriched.push(article);
        continue;
      }

      const input = {
        title: article.title,
        summary: article.summary,
        publishedAt: article.publishedAt,
        topics,
      };

      let decision: Evaluation | null = null;
      if (process.env.ENABLE_GOOGLE_DECISIONS === 'true') {
        const cacheKey = this.cache.key('article-decision-v1', {
          title: input.title,
          summary: input.summary,
          publishedAt: input.publishedAt,
          topics: input.topics,
          allowedModels: process.env.GEMINI_FREE_DECISION_MODELS ?? '',
        });
        decision = await this.cache.get<Evaluation>(cacheKey);
        if (!decision) {
          decision = await this.decisions.evaluatePublicArticle(input);
          if (decision) {
            await this.cache.set(cacheKey, decision.model, decision, 6);
          }
        }
      }

      const embedding = await this.canRun()
        ? await this.embeddings.embedPublicArticle(article.title, article.summary)
        : null;
      const relatedArticles: Array<{ id: string; similarity: number }> = [];

      if (embedding) {
        const indexKey = this.cache.key(
          'public-article-embedding-index-v1',
          { id: article.id, model: embedding.model },
        );
        await this.cache.set(indexKey, embedding.model, {
          kind: 'public-article-embedding-index',
          id: article.id,
          embedding,
        } satisfies IndexedEmbedding, 24 * 30);

        const records = await this.cache.list(embedding.model);
        for (const record of records) {
          const previous = record.result as unknown as Partial<IndexedEmbedding>;
          if (
            previous.kind !== 'public-article-embedding-index' ||
            typeof previous.id !== 'string' ||
            previous.id === article.id ||
            !previous.embedding
          ) continue;

          const similarity = cosineSimilarity(embedding, previous.embedding);
          if (similarity !== null && similarity >= 0.85) {
            relatedArticles.push({ id: previous.id, similarity });
          }
        }
      }

      enriched.push({
        ...article,
        ...(decision ? {
          decision: {
            model: decision.model,
            recommendation: recommendArticle(decision),
            relevance: decision.relevant.noul,
            usefulness: decision.useful.noul,
          },
        } : {}),
        ...(relatedArticles.length ? { relatedArticles } : {}),
      });
    }

    return [...enriched, ...articles.slice(5)];
  }
}
