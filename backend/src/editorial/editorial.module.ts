import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AgentRuntimeModule } from '../agent-runtime/agent-runtime.module';
import { OrchestrationModule } from '../orchestration/orchestration.module';
import { EditorialService } from './editorial.service';
import { EditorialController } from './editorial.controller';

@Module({
  imports: [DatabaseModule, AgentRuntimeModule, OrchestrationModule],
  providers: [EditorialService],
  controllers: [EditorialController],
  exports: [EditorialService],
})
export class EditorialModule {}
