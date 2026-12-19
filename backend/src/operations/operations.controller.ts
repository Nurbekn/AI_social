import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
} from '@nestjs/common';
import { MemoryService } from './memory.service';
import { JobsService } from './jobs.service';
import {
  CreateAgentJobDto,
  CreateMemoryDto,
  CreatePublishJobDto,
  CreateResearchJobDto,
} from './operations.dto';

@Controller('operations')
export class OperationsController {
  constructor(
    private readonly memory: MemoryService,
    private readonly jobs: JobsService,
  ) {}
  @Post('memory') saveMemory(@Body() dto: CreateMemoryDto) {
    return this.memory.save(dto.brandId, dto.category, dto.content);
  }
  @Get('memory/:brandId') memories(
    @Param('brandId', ParseUUIDPipe) id: string,
  ) {
    return this.memory.list(id);
  }
  @Post('memory/:id/archive') archive(@Param('id', ParseUUIDPipe) id: string) {
    return this.memory.archive(id);
  }
  @Get('jobs') list() {
    return this.jobs.list();
  }
  @Post('jobs/agent') agentJob(@Body() dto: CreateAgentJobDto) {
    return this.jobs.createAgentJob(dto);
  }
  @Post('jobs/publish') publishJob(@Body() dto: CreatePublishJobDto) {
    return this.jobs.createPublishJob(dto);
  }
  @Post('jobs/research') researchJob(@Body() dto: CreateResearchJobDto) {
    return this.jobs.createResearchJob(dto);
  }
  @Post('jobs/:id/run') run(@Param('id', ParseUUIDPipe) id: string) {
    return this.jobs.run(id);
  }
  @Post('jobs/:id/cancel') cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.jobs.cancel(id);
  }
}
