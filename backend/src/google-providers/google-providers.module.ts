import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { GeminiService } from './gemini.service';
import { AntigravityService } from './antigravity.service';
import { ModelQuotaService } from './model-quota.service';
import { DecisionService } from './decision.service';
import { EmbeddingService } from './embedding.service';
import { AiCacheService } from './ai-cache.service';
import { TaskModelSettingsService } from '../model-router/task-model-settings.service';
import { GoogleProvidersController } from './google-providers.controller';
@Module({
  imports: [DatabaseModule],
  providers: [
    GeminiService,
    AntigravityService,
    ModelQuotaService,
    DecisionService,
    EmbeddingService,
    AiCacheService,
    TaskModelSettingsService,
  ],
  controllers: [GoogleProvidersController],
  exports: [
    GeminiService,
    AntigravityService,
    ModelQuotaService,
    DecisionService,
    EmbeddingService,
    AiCacheService,
    TaskModelSettingsService,
  ],
})
export class GoogleProvidersModule {}
