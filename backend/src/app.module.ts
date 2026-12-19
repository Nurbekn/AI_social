import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';

import { AppController } from './app.controller';
import { AppService } from './app.service';
import { HealthModule } from './health/health.module';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './auth/auth.module';
import { AgentsModule } from './agents/agents.module';
import { AtlasModule } from './atlas/atlas.module';
import { AuditModule } from './audit/audit.module';
import { ApprovalsModule } from './approvals/approvals.module';
import { ModelRouterModule } from './model-router/model-router.module';
import { CodexModule } from './codex/codex.module';
import { ProvidersModule } from './providers/providers.module';
import { AgentRuntimeModule } from './agent-runtime/agent-runtime.module';
import { OrchestrationModule } from './orchestration/orchestration.module';
import { CreativeModule } from './creative/creative.module';
import { ContentModule } from './content/content.module';
import { ResearchModule } from './research/research.module';
import { EditorialModule } from './editorial/editorial.module';
import { VideoModule } from './video/video.module';
import { IntelligenceModule } from './intelligence/intelligence.module';
import { OperationsModule } from './operations/operations.module';
import { PublishingModule } from './publishing/publishing.module';
import { GoogleProvidersModule } from './google-providers/google-providers.module';
import { AudioModule } from './audio/audio.module';
import { AtlasCommandModule } from './atlas-command/atlas-command.module';
import { MeetingsModule } from './meetings/meetings.module';
import { CommunityModule } from './community/community.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile:
        process.env.AI_OS_OFFLINE_TEST === '1' ||
        Boolean(process.env.AIOS_DESKTOP_INSTANCE),
    }),
    HealthModule,
    DatabaseModule,
    AuthModule,
    AgentsModule,
    AtlasModule,
    AuditModule,
    ApprovalsModule,
    ModelRouterModule,
    CodexModule,
    ProvidersModule,
    AgentRuntimeModule,
    OrchestrationModule,
    CreativeModule,
    ContentModule,
    ResearchModule,
    EditorialModule,
    VideoModule,
    IntelligenceModule,
    OperationsModule,
    PublishingModule,
    GoogleProvidersModule,
    AudioModule,
    AtlasCommandModule,
    MeetingsModule,
    CommunityModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
