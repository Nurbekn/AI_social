import { Controller, Get, Post, Patch, Body, Param } from '@nestjs/common';
import { AgentsService } from './agents.service';
import {
  CreateAgentDto,
  ImportAgentDto,
  UpdatePromptDto,
  RestorePromptDto,
  UpdateAgentModelDto,
} from './dto/agent.dto';

@Controller('agents')
export class AgentsController {
  constructor(private readonly agentsService: AgentsService) {}

  @Post()
  create(@Body() dto: CreateAgentDto) {
    return this.agentsService.create(dto);
  }

  @Post('legacy-import')
  importLegacy(@Body() dto: ImportAgentDto) {
    return this.agentsService.importLegacy(dto);
  }

  @Get()
  findAll() {
    return this.agentsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.agentsService.findOne(id);
  }

  @Get(':id/prompt/history')
  getHistory(@Param('id') id: string) {
    return this.agentsService.getHistory(id);
  }

  @Patch(':id/prompt')
  updatePrompt(@Param('id') id: string, @Body() dto: UpdatePromptDto) {
    return this.agentsService.updatePrompt(id, dto);
  }

  @Patch(':id/model')
  updateModel(@Param('id') id: string, @Body() dto: UpdateAgentModelDto) {
    return this.agentsService.updateModel(id, dto);
  }

  @Post(':id/prompt/restore')
  restorePrompt(@Param('id') id: string, @Body() dto: RestorePromptDto) {
    return this.agentsService.restorePrompt(id, dto);
  }
}
