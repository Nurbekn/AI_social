import { ToolRegistryModule } from '../tool-registry/tool-registry.module';
import { AgentContextService } from './agent-context.service';
import { AgentMemoryService } from './agent-memory.service';
import { AgentStudioService } from './agent-studio.service';
import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ModelRouterModule } from '../model-router/model-router.module';
import { AgentRuntimeService } from './agent-runtime.service';
import { AgentRuntimeController } from './agent-runtime.controller';

@Module({
  imports: [DatabaseModule, ModelRouterModule, ToolRegistryModule],
  controllers: [AgentRuntimeController],
  providers: [
    AgentRuntimeService,
    AgentContextService,
    AgentMemoryService,
    AgentStudioService,
  ],
  exports: [AgentRuntimeService],
})
export class AgentRuntimeModule {}
