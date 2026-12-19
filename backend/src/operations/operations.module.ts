import { IntelligenceModule } from '../intelligence/intelligence.module';
import { Module } from '@nestjs/common';
import { ModelRouterModule } from '../model-router/model-router.module';
import { OfficeDirectorService } from './office-director.service';
import { OfficeReportsService } from './office-reports.service';
import { OfficeService } from '../atlas-command/office.service';
import { OfficeController } from './office.controller';
import { DatabaseModule } from '../database/database.module';
import { AgentRuntimeModule } from '../agent-runtime/agent-runtime.module';
import { PublishingModule } from '../publishing/publishing.module';
import { ResearchModule } from '../research/research.module';
import { MemoryService } from './memory.service';
import { JobsService } from './jobs.service';
import { SchedulerService } from './scheduler.service';
import { OperationsController } from './operations.controller';

import { OrchestrationModule } from '../orchestration/orchestration.module';
import { SetupService } from './setup.service';
import { SetupController } from './setup.controller';
import { ProvidersModule } from '../providers/providers.module';
import { GoogleProvidersModule } from '../google-providers/google-providers.module';
import { ScheduledPublicationService } from './scheduled-publication.service';
import { SmartNewsService } from './smart-news.service';
import { CreativeModule } from '../creative/creative.module';
import { VideoModule } from '../video/video.module';
import { AutomaticCreativeService } from './automatic-creative.service';
import { ChannelDnaService } from './channel-dna.service';

@Module({
  imports: [
    DatabaseModule,
    IntelligenceModule,
    ModelRouterModule,
    AgentRuntimeModule,
    ResearchModule,
    PublishingModule,
    OrchestrationModule,
    ProvidersModule,
    GoogleProvidersModule,
    CreativeModule,
    VideoModule,
  ],
  providers: [
    MemoryService,
    JobsService,
    SchedulerService,
    OfficeDirectorService,
    OfficeReportsService,
    OfficeService,
    SetupService,
    ScheduledPublicationService,
    SmartNewsService,
    AutomaticCreativeService,
    ChannelDnaService,
  ],
  controllers: [OperationsController, OfficeController, SetupController],
  exports: [
    MemoryService,
    JobsService,
    OfficeService,
    OfficeDirectorService,
    OfficeReportsService,
  ],
})
export class OperationsModule {}
