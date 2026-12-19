import { DatabaseModule } from '../database/database.module';
import { GeminiService } from '../google-providers/gemini.service';
import { GoogleProvidersModule } from '../google-providers/google-providers.module';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MODEL_PROVIDERS } from './provider.types';
import { ModelRouterService } from './model-router.service';
import { QuotaGuardianService } from './quota-guardian.service';
import { GptProvider } from './providers/gpt.provider';
import { ProvidersModule } from '../providers/providers.module';
import { AgentsModule } from '../agents/agents.module';
import { RoutingPolicyService } from './routing-policy.service';
import { RoutingPolicyController } from './routing-policy.controller';

@Module({
  imports: [ProvidersModule, GoogleProvidersModule, DatabaseModule, AgentsModule],
  controllers: [RoutingPolicyController],
  providers: [
    ModelRouterService,
    RoutingPolicyService,
    QuotaGuardianService,
    GptProvider,
    {
      provide: MODEL_PROVIDERS,
      inject: [GptProvider, GeminiService, ConfigService],
      useFactory: (
        gpt: GptProvider,
        gemini: GeminiService,
        config: ConfigService,
      ) => [
        {
          adapter: gemini,
          enabled: true,
          funding: 'free',
          fundingVerified: gemini.fundingVerified,
          maxRequestsPerHour: 6,
        },
        {
          adapter: gpt,
          enabled: true,
          funding: 'subscription',
          fundingVerified: config.get('GPT_PLAN_USAGE_CONFIRMED') === 'true',
          maxRequestsPerHour: 6,
        },
      ],
    },
  ],
  exports: [ModelRouterService, GptProvider, QuotaGuardianService],
})
export class ModelRouterModule {}
