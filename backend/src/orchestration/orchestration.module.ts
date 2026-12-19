import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AgentRuntimeModule } from '../agent-runtime/agent-runtime.module';
import { CreativeModule } from '../creative/creative.module';
import { ContentModule } from '../content/content.module';
import { OrchestrationService } from './orchestration.service';
import { OrchestrationController } from './orchestration.controller';

import { ModelRouterModule } from '../model-router/model-router.module';
import { ContentProductionService } from './content-production.service';
import { VisualBriefService } from './visual-brief.service';
import { WorkflowService } from './workflow.service';

import { ResearchModule } from '../research/research.module';
import { MarketWorkflowService } from './market-workflow.service';

import { StudioModule } from '../studio/studio.module';
import { StudioController } from '../studio/studio.controller';

@Module({
  imports: [
    DatabaseModule,
    AgentRuntimeModule,
    CreativeModule,
    ContentModule,
    ModelRouterModule,
    ResearchModule,
    StudioModule,
  ],
  providers: [
    OrchestrationService,
    WorkflowService,
    MarketWorkflowService,
    ContentProductionService,
    VisualBriefService,
  ],
  controllers: [OrchestrationController, StudioController],
  exports: [OrchestrationService, WorkflowService],
})
export class OrchestrationModule {}
