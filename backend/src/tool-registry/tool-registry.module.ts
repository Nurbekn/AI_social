import { Module } from '@nestjs/common';
import { AgentsModule } from '../agents/agents.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { ToolRegistryService } from './tool-registry.service';

import { ResearchModule } from '../research/research.module';

@Module({
  imports: [AgentsModule, PermissionsModule, ResearchModule],
  providers: [ToolRegistryService],
  exports: [ToolRegistryService],
})
export class ToolRegistryModule {}
