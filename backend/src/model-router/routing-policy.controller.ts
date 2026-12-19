import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Patch,
  ServiceUnavailableException,
} from '@nestjs/common';

import { GeminiService } from '../google-providers/gemini.service';
import { GptAccountsService } from '../providers/gpt-accounts.service';
import { RoutingPolicyService } from './routing-policy.service';
import {
  GOOGLE_MODELS,
  TASK_ROUTES,
  TASK_LABELS,
  googleModelOrder,
  gptModelOrder,
  isAllowedGptModel,
  type TaskKind,
} from './task-models';
import {
  TaskModelSettingsService,
  prioritizeModel,
} from './task-model-settings.service';

@Controller('providers/routing')
export class RoutingPolicyController {
  constructor(
    private readonly policy: RoutingPolicyService,
    private readonly gemini: GeminiService,
    private readonly accounts: GptAccountsService,
    private readonly settings: TaskModelSettingsService,
  ) {}

  @Get()
  get() {
    return this.policy.get();
  }

  @Patch()
  updateLegacy() {
    throw new BadRequestException('Use task-based model settings');
  }

  private async gptModels() {
    return (await this.accounts.listModels()).filter(model =>
      isAllowedGptModel(model.slug, model.displayName),
    );
  }

  @Get('tasks')
  async tasks() {
    const [google, gpt, overrides] = await Promise.all([
      this.gemini.eligibleModels().catch(() => null),
      this.gptModels().catch(() => null),
      this.settings.list(),
    ]);

    return {
      providerOrder: ['gemini', 'gpt'],
      astraBlocked: true,
      paidFallback: false,
      antigravityActive: false,
      googleVerified: this.gemini.fundingVerified,
      googleCatalogAvailable: google !== null,
      gptCatalogAvailable: gpt !== null,

      tasks: (Object.keys(TASK_ROUTES) as TaskKind[]).map(task => {
        const saved = overrides.find(item => item.task === task);
        const eligibleModels = googleModelOrder(task, google ?? []);
        const configuredGptModels = gptModelOrder(task);
        const gptOptions = (gpt ?? []).filter(model =>
          configuredGptModels.includes(model.slug),
        );

        return {
          task,
          label: TASK_LABELS[task],
          plannedModels: TASK_ROUTES[task].map(slot => GOOGLE_MODELS[slot]),
          eligibleModels,
          googleOptions: eligibleModels.map(id => ({
            id,
            name: google?.find(model => model.id === id)?.name ?? id,
          })),
          configuredGptModels,
          gptOptions,
          geminiModelId: saved?.geminiModelId ?? null,
          gptModelId: saved?.gptModelId ?? null,
          effectiveGoogleOrder: prioritizeModel(
            eligibleModels,
            saved?.geminiModelId,
          ),
          effectiveGptOrder: prioritizeModel(
            configuredGptModels.filter(id =>
              gptOptions.some(model => model.slug === id),
            ),
            saved?.gptModelId,
          ),
        };
      }),
    };
  }

  @Patch('tasks/:task')
  async save(@Param('task') rawTask: string, @Body() raw: unknown) {
    if (!Object.prototype.hasOwnProperty.call(TASK_ROUTES, rawTask)) {
      throw new BadRequestException('Invalid task');
    }
    const task = rawTask as TaskKind;

    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      throw new BadRequestException('Invalid model settings');
    }
    const input = raw as Record<string, unknown>;

    function modelId(value: unknown): string | null {
      if (value === null) return null;
      if (
        typeof value !== 'string' ||
        !value.trim() ||
        value.length > 150
      ) {
        throw new BadRequestException('Invalid model identifier');
      }
      return value;
    }

    const geminiModelId = modelId(input.geminiModelId);
    const gptModelId = modelId(input.gptModelId);

    if (geminiModelId) {
      const models = await this.gemini.eligibleModels().catch(() => null);
      if (!models) {
        throw new ServiceUnavailableException('Gemini model list unavailable');
      }
      if (!googleModelOrder(task, models).includes(geminiModelId)) {
        throw new BadRequestException('Model is not permitted for this task');
      }
    }

    if (gptModelId) {
      const models = await this.gptModels().catch(() => null);
      if (!models) {
        throw new ServiceUnavailableException('ChatGPT model list unavailable');
      }
      if (
        !gptModelOrder(task).includes(gptModelId) ||
        !models.some(model => model.slug === gptModelId)
      ) {
        throw new BadRequestException('GPT model is not permitted');
      }
    }

    return this.settings.save(task, geminiModelId, gptModelId);
  }
}
