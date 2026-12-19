import { Injectable } from '@nestjs/common';
import { GeminiService } from './gemini.service';
import { ModelQuotaService } from './model-quota.service';

type DecisionAnswer = {
  type: 'noul';
  noul: number;
  confidence: number;
};

const QUESTION_SET = {
  relevant: {
    type: 'noul',
    instructions:
      'Is this public article relevant to the stated brand topics?',
  },

  useful: {
    type: 'noul',
    instructions:
      'Does the article contain useful substantive information?',
  },

  timely: {
    type: 'noul',
    instructions:
      'Does the article describe a time-sensitive development based on the supplied evidence?',
  },

  lowValue: {
    type: 'noul',
    instructions:
      'Is the content mostly sensationalism or empty hype?',
  },
} as const;

function validAnswer(
  value: unknown,
): value is DecisionAnswer {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const answer = value as DecisionAnswer;

  return (
    answer.type === 'noul' &&
    Number.isFinite(answer.noul) &&
    answer.noul >= 0 &&
    answer.noul <= 1 &&
    Number.isFinite(answer.confidence) &&
    answer.confidence >= 0 &&
    answer.confidence <= 1
  );
}

@Injectable()
export class DecisionService {
  constructor(
    private readonly gemini: GeminiService,
    private readonly quota: ModelQuotaService,
  ) {}

  async evaluatePublicArticle(article: {
    title: string;
    summary: string;
    publishedAt: string | null;
    topics: string[];
  }) {
    if (
      !this.gemini.fundingVerified ||
      process.env.ENABLE_GOOGLE_DECISIONS !== 'true'
    ) {
      return null;
    }

    const allowed = new Set(
      (process.env.GEMINI_FREE_DECISION_MODELS ?? '')
        .split(',')
        .map(value => value.trim())
        .filter(Boolean)
    );

    const candidates = [
      {
        id: 'gemini-decision-2',
        quota: 'decision2',
      },
      {
        id: 'gemini-decision-1',
        quota: 'decision1',
      },
    ] as const;

    const input = JSON.stringify({
      today: new Date().toISOString(),
      topics: article.topics.slice(0, 20),
      title: article.title.slice(0, 300),
      summary: article.summary.slice(0, 3000),
      publishedAt: article.publishedAt,
    });

    const estimatedTokens =
      Buffer.byteLength(
        JSON.stringify({
          input,
          questions: QUESTION_SET,
        }),
        'utf8',
      ) * 2 + 256;

    for (const candidate of candidates) {
      if (!allowed.has(candidate.id)) continue;

      if (
        !(await this.quota.reserve(
          candidate.quota,
          estimatedTokens,
        ))
      ) {
        continue;
      }

      try {
        const response = await fetch(
          'https://generativelanguage.googleapis.com/v1beta/decisions',
          {
            method: 'POST',

            headers: {
              'x-goog-api-key':
                process.env.GEMINI_API_KEY!,
              'Content-Type': 'application/json',
            },

            redirect: 'error',
            signal: AbortSignal.timeout(20000),

            body: JSON.stringify({
              model: candidate.id,
              input,
              questions: QUESTION_SET,
            }),
          },
        );

        if (response.status === 429) {
          await this.quota.cooldown(
            candidate.quota,
            response.headers.get('retry-after'),
          );
          return null;
        }

        if (!response.ok) return null;

        const data = await response.json() as {
          answers?: Record<string, unknown>;
          usage?: {
            total_input_tokens?: number;
          };
        };

        const answers = data.answers;

        if (!answers) return null;

        const relevant = answers.relevant;
        const useful = answers.useful;
        const timely = answers.timely;
        const lowValue = answers.lowValue;

        if (
          !validAnswer(relevant) ||
          !validAnswer(useful) ||
          !validAnswer(timely) ||
          !validAnswer(lowValue)
        ) {
          return null;
        }

        return {
          model: candidate.id,
          relevant,
          useful,
          timely,
          lowValue,

          inputTokens:
            data.usage?.total_input_tokens ?? null,
        };
      } catch {
        return null;
      }
    }

    return null;
  }
}
