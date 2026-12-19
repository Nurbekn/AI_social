import { Module } from '@nestjs/common';
import { ToolRegistryModule } from '../tool-registry/tool-registry.module';
import { ContextService } from './context.service';

@Module({
  imports: [ToolRegistryModule],
  providers: [ContextService],
  exports: [ContextService],
})
export class ContextModule {}
