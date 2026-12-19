import { PublishingModule } from '../publishing/publishing.module';
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AgentRuntimeModule } from '../agent-runtime/agent-runtime.module';
import { IntelligenceService } from './intelligence.service';
import { GrowthPlanningService } from './growth-planning.service';
import { MetricsSyncService } from './metrics-sync.service';
import { IntelligenceController } from './intelligence.controller';
import { GrowthController } from './growth.controller';

@Module({
  imports: [DatabaseModule, AgentRuntimeModule, PublishingModule],
  providers: [IntelligenceService, GrowthPlanningService, MetricsSyncService],
  controllers: [IntelligenceController, GrowthController],
  exports: [IntelligenceService, GrowthPlanningService, MetricsSyncService],
})
export class IntelligenceModule {}
