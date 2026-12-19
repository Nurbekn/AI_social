import { createHash } from 'node:crypto';
import type {
  ModelProvider,
  ModelRequest,
  ProviderResult,
} from '../model-router/provider.types';
import { googleModelOrder } from '../model-router/task-models';
import {
  TaskModelSettingsService,
  prioritizeModel,
} from '../model-router/task-model-settings.service';
import { ModelQuotaService } from './model-quota.service';
import { textQuotaKey } from './model-quota.config';
import { Injectable, ServiceUnavailableException } from '@nestjs/common';
interface GeminiModel {
  name: string;
  displayName?: string;
  supportedGenerationMethods?: string[];
}
@Injectable()
export class GeminiService implements ModelProvider {
  readonly name = 'gemini' as const;

  constructor(
    private readonly quota: ModelQuotaService,
    private readonly taskSettings: TaskModelSettingsService,
  ) {}

  private modelCache?: {
    credentialHash: string;
    expiresAt: number;
    models: Array<{ id: string; name: string }>;
  };

  get fundingVerified() {
    const key = process.env.GEMINI_API_KEY;
    return (
      process.env.ENABLE_GEMINI_INFERENCE === 'true' &&
      process.env.GEMINI_FREE_TIER_CONFIRMED === 'true' &&
      !!key &&
      !!process.env.GEMINI_MODEL &&
      createHash('sha256').update(key).digest('hex') ===
        process.env.GEMINI_FREE_KEY_SHA256
    );
  }

  async generate(request: ModelRequest): Promise<ProviderResult> {
    if (!this.fundingVerified) {
      return { status: 'unavailable' };
    }

    const models = await this.eligibleModels();

    const task = request.task ?? 'writing';
    const settings = request.modelId
      ? null
      : await this.taskSettings.get(task);
    const candidates = request.modelId
      ? [request.modelId]
      : prioritizeModel(
          googleModelOrder(task, models),
          settings?.geminiModelId,
        );

    let unavailable: string | undefined;
    for (const id of candidates) {
      const model = models.find(item => item.id === id);

      if (!model) continue;

      const quotaKey = textQuotaKey(model);

      if (!quotaKey || await this.quota.isCoolingDown(quotaKey)) continue;

      const isGemma = /^models\/gemma-/i.test(model.id);

      if (isGemma && request.task !== 'short_text') {
        continue;
      }

      const system = request.messages.filter(
        message => message.role === 'system'
      );

      const body = {
        ...(!isGemma && system.length
          ? {
              systemInstruction: {
                parts: system.map(({ content }) => ({
                  text: content,
                })),
              },
            }
          : {}),

        contents: isGemma
          ? [{
              role: 'user',
              parts: [{
                text: request.messages
                  .map(message =>
                    `${message.role}: ${message.content}`
                  )
                  .join('\n\n'),
              }],
            }]
          : request.messages
              .filter(message => message.role !== 'system')
              .map(message => ({
                role: message.role === 'assistant'
                  ? 'model'
                  : 'user',

                parts: [{ text: message.content }],
              })),

      };

      const url =
        `https://generativelanguage.googleapis.com/v1beta/${model.id}`;

      const headers = {
        'x-goog-api-key': process.env.GEMINI_API_KEY!,
        'Content-Type': 'application/json',
      };

      const count = await fetch(`${url}:countTokens`, {
        method: 'POST',
        headers,
        redirect: 'error',
        signal: AbortSignal.timeout(15000),

        body: JSON.stringify({
          generateContentRequest: {
            model: model.id,
            ...body,
          },
        }),
      });

      if (count.status === 429) {
        await this.quota.cooldown(quotaKey, count.headers.get('retry-after'));
        continue;
      }

      if (!count.ok) {
        unavailable = `GEMINI_COUNT_HTTP_${count.status}`;
        continue;
      }

      const tokenData = await count.json() as {
        totalTokens?: number;
      };

      const inputTokens = tokenData.totalTokens;

      if (
        typeof inputTokens !== 'number' ||
        !Number.isSafeInteger(inputTokens) ||
        inputTokens <= 0
      ) {
        continue;
      }

      if (isGemma && inputTokens > 1500) continue;

      const reserved = await this.quota.reserve(
        quotaKey,
        inputTokens,
      );

      if (!reserved) continue;

      const response = await fetch(
        `${url}:generateContent`,
        {
          method: 'POST',
          headers,
          redirect: 'error',
          signal: AbortSignal.timeout(60000),
          body: JSON.stringify({
            ...body,
            generationConfig: {
              maxOutputTokens: request.maxOutputTokens,
              ...(!isGemma && request.jsonOutput ? { responseMimeType: 'application/json' } : {}),
              ...(!isGemma && request.responseJsonSchema ? { responseJsonSchema: request.responseJsonSchema } : {}),
            },
          }),
        },
      );

      if (response.status === 429) {
        await this.quota.cooldown(quotaKey, response.headers.get('retry-after'));
        continue;
      }

      if (!response.ok) {
        unavailable = `GEMINI_GENERATE_HTTP_${response.status}`;
        continue;
      }

      const data = await response.json() as {
        candidates?: Array<{
          content?: {
            parts?: Array<{
              text?: string;
              thought?: boolean;
            }>;
          };
        }>;

        usageMetadata?: {
          promptTokenCount?: number;
          candidatesTokenCount?: number;
        };
      };

      const text = data.candidates?.[0]?.content?.parts
        ?.filter(part => !part.thought)
        .map(part => part.text ?? '')
        .join('');

      if (!text?.trim()) {
        unavailable = 'GEMINI_EMPTY_RESPONSE';
        continue;
      }

      return {
        status: 'success',
        text,
        model: model.id,
        inputTokens:
          data.usageMetadata?.promptTokenCount ?? inputTokens,
        outputTokens:
          data.usageMetadata?.candidatesTokenCount,
      };
    }

    return unavailable ? { status: 'unavailable', reason: unavailable } : { status: 'local_budget_exhausted' };
  }

  async listModels() {
    const key = process.env.GEMINI_API_KEY;
    if (!key)
      throw new ServiceUnavailableException('Gemini API is not configured');
    const credentialHash = createHash('sha256').update(key).digest('hex');
    const cache = this.modelCache;
    if (
      cache?.credentialHash === credentialHash &&
      cache.expiresAt > Date.now()
    )
      return cache.models;
    try {
      const models: GeminiModel[] = [];
      const seen = new Set<string>();
      let pageToken: string | undefined;
      do {
        const url = new URL(
          'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',
        );
        if (pageToken) url.searchParams.set('pageToken', pageToken);
        const response = await fetch(url, {
          headers: { 'x-goog-api-key': key },
          redirect: 'error',
          signal: AbortSignal.timeout(15000),
        });
        if (!response.ok) throw new Error();
        const data = (await response.json()) as {
          models?: GeminiModel[];
          nextPageToken?: string;
        };
        models.push(...(data.models ?? []));
        pageToken = data.nextPageToken;
        if (pageToken && (seen.has(pageToken) || seen.size >= 9))
          throw new Error();
        if (pageToken) seen.add(pageToken);
      } while (pageToken);
      const available = models
        .filter((model) =>
          model.supportedGenerationMethods?.includes('generateContent'),
        )
        .map((model) => ({
          id: model.name,
          name: model.displayName ?? model.name,
        }));
      this.modelCache = {
        credentialHash,
        models: available,
        expiresAt: Date.now() + 60_000,
      };
      return available;
    } catch {
      throw new ServiceUnavailableException('Gemini connection failed');
    }
  }
  async eligibleModels() {
    if (!this.fundingVerified) return [];
    const allowed = new Set([
      process.env.GEMINI_MODEL,
      ...(process.env.GEMINI_FREE_MODELS ?? '')
        .split(',')
        .map(value => value.trim())
        .filter(Boolean),
    ]);
    return (await this.listModels()).filter(model =>
      allowed.has(model.id) &&
      /^models\/(?:gemini|gemma)-[a-z0-9.-]+$/.test(model.id) &&
      !/astra|tts|live|image|embedding|transcribe|robotics|decision|omni/i.test(model.id + " " + model.name) &&
      !!textQuotaKey(model)
    );
  }
  async status() {
    if (!process.env.GEMINI_API_KEY)
      return { configured: false, connected: false, inferenceEnabled: false };
    const models = await this.listModels();
    return {
      configured: true,
      connected: true,
      availableModels: models.length,
      model: process.env.GEMINI_MODEL ?? null,
      fundingVerified: this.fundingVerified,
      inferenceEnabled:
        this.fundingVerified &&
        models.some(({ id }) => id === process.env.GEMINI_MODEL),
    };
  }
}
