import { Injectable, ForbiddenException } from '@nestjs/common';
import { GptAccountsService } from '../../providers/gpt-accounts.service';
import type {
  ModelProvider,
  ModelRequest,
  ProviderResult,
} from '../provider.types';
import {
  isAllowedGptModel,
  isBlockedGptModel,
  gptModelOrder,
} from '../task-models';
import {
  TaskModelSettingsService,
  prioritizeModel,
} from '../task-model-settings.service';

@Injectable()
export class GptProvider implements ModelProvider {
  readonly name = 'gpt' as const;

  constructor(
    private readonly accounts: GptAccountsService,
    private readonly taskSettings: TaskModelSettingsService,
  ) {}

  async isReady() {
    try {
      const status = await this.accounts.getStatus();
      return (
        status.status === 'connected' && status.sharing && status.usageConfirmed
      );
    } catch {
      return false;
    }
  }

  async generate(request: ModelRequest): Promise<ProviderResult> {
    if (
      request.modelId &&
      isBlockedGptModel(request.modelId)
    ) {
      return { status: 'unavailable' };
    }

    try {
      return await this.accounts.withInference(
        async (client): Promise<ProviderResult> => {
          const models = (await client.listModels())
            .filter(item =>
              isAllowedGptModel(
                item.slug,
                item.displayName,
              )
            );

          const task = request.task ?? 'writing';
          const settings = request.modelId
            ? null
            : await this.taskSettings.get(task);
          const candidates = request.modelId
            ? [request.modelId]
            : prioritizeModel(
                gptModelOrder(task),
                settings?.gptModelId,
              );

          const model = candidates
            .map(id =>
              models.find(item => item.slug === id)
            )
            .find(item => item !== undefined);

          if (!model) {
            return { status: 'unavailable' };
          }

          const instructions = request.messages
            .filter((message) => message.role === 'system')
            .map((message) => message.content)
            .join('\n\n');
          const input = request.messages.flatMap((message) =>
            message.role === 'system'
              ? []
              : [{ role: message.role, content: message.content }],
          );

          const result = await client.streamResponse({
            model: model.slug,
            instructions,
            input,
            signal: AbortSignal.timeout(60000),
          });
          if (!result.text.trim()) throw new Error('Empty GPT response');
          return { status: 'success', text: result.text, model: model.slug };
        },
      );
    } catch (error: unknown) {
      if (error instanceof ForbiddenException) return { status: 'unavailable' };
      if (
        error &&
        typeof error === 'object' &&
        'code' in error &&
        error.code === 'subscription_sharing_usage_limit_exceeded'
      ) {
        return { status: 'quota_exceeded' };
      }
      throw new Error('GPT request failed');
    }
  }
}
