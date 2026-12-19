import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
} from '@nestjs/common';
import { OrchestrationService } from './orchestration.service';
import { WorkflowService } from './workflow.service';
import { VisualBriefService } from './visual-brief.service';
import {
  ContentWorkflowDto,
  OwnerProductionDto,
  EditVisualDto,
  PrepareVisualDto,
} from './orchestration.dto';

@Controller('orchestration')
export class OrchestrationController {
  constructor(
    private readonly orchestration: OrchestrationService,
    private readonly workflows: WorkflowService,
    private readonly visual: VisualBriefService,
  ) {}

  @Get('drafts/:id/creative')
  inspectVisual(@Param('id', ParseUUIDPipe) id: string) {
    return this.visual.inspect(id);
  }

  @Post('drafts/:id/creative')
  async prepareVisual(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PrepareVisualDto,
  ) {
    const workflow = await this.workflows.createVisual(
      dto.requestId,
      `Prepare ${dto.mode} for draft ${id}`,
      id,
      dto.mode,
    );
    return { workflowId: workflow.id };
  }

  @Patch('drafts/:id/creative')
  editVisual(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: EditVisualDto,
  ) {
    return this.visual.edit(
      id,
      dto.expectedRevision,
      dto.brief,
      dto.imagePrompt,
    );
  }

  @Post('content-workflows')
  async createProduction(@Body() dto: OwnerProductionDto) {
    const command = JSON.stringify({
      topic: dto.topic.trim(),
      brandId: dto.brandId,
      channel: dto.channel,
      language: dto.language,
      media: dto.media,
    });
    const workflow = await this.workflows.createOwnerProduction(
      dto.requestId, command, dto.brandId, dto.channel, dto.language,
      { idea: dto.topic, media: dto.media },
    );
    return { workflowId: workflow.id };
  }

  @Post('content')
  createContent(@Body() dto: ContentWorkflowDto) {
    return this.orchestration.createContent(dto);
  }
}
