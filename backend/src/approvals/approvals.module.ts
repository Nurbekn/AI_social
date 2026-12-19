import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AgentsModule } from '../agents/agents.module';
import { AuditModule } from '../audit/audit.module';
import { ApprovalsService } from './approvals.service';
import { ApprovalsController } from './approvals.controller';

import { PublishingModule } from '../publishing/publishing.module';

@Module({
  imports: [DatabaseModule, AgentsModule, AuditModule, PublishingModule],
  controllers: [ApprovalsController],
  providers: [ApprovalsService],
  exports: [ApprovalsService],
})
export class ApprovalsModule {}
