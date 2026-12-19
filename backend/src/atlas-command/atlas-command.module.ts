import { IntelligenceModule } from '../intelligence/intelligence.module';
import { Module } from '@nestjs/common';
import { CreativeModule } from '../creative/creative.module';
import { DatabaseModule } from '../database/database.module';
import { ModelRouterModule } from '../model-router/model-router.module';
import { AtlasCommandService } from './atlas-command.service';
import { AtlasCommandController } from './atlas-command.controller';
import { OperationsModule } from '../operations/operations.module';

import { ApprovalsModule } from '../approvals/approvals.module';
import { ContentModule } from '../content/content.module';
import { PublishingModule } from '../publishing/publishing.module';
import { ToolRegistryModule } from '../tool-registry/tool-registry.module';
import { OrchestrationModule } from '../orchestration/orchestration.module';
import { OwnerActionsService } from './owner-actions.service';

import { ResearchModule } from '../research/research.module';
import { AtlasMarketService } from './atlas-market.service';

import { StudioModule } from '../studio/studio.module';

@Module({
  imports: [
    DatabaseModule,
    IntelligenceModule,
    OperationsModule,
    CreativeModule,
    ModelRouterModule,
    ApprovalsModule,
    ContentModule,
    PublishingModule,
    ToolRegistryModule,
    OrchestrationModule,
    ResearchModule,
    StudioModule,
  ],
  controllers: [AtlasCommandController],
  providers: [AtlasCommandService, OwnerActionsService, AtlasMarketService],
  exports: [AtlasCommandService],
})
export class AtlasCommandModule {}
