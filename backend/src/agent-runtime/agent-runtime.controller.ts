import { isUUID } from 'class-validator';
import {
  Body,
  Controller,
  Get,
  Patch,
  Delete,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  BadRequestException,
} from '@nestjs/common';
import { AgentRuntimeService } from './agent-runtime.service';
import { AgentStudioService } from './agent-studio.service';
import { AgentMemoryService } from './agent-memory.service';
import {
  RunAgentDto,
  PreviewAgentDto,
  SaveRoleDto,
  SaveAgentMemoryDto,
} from './agent-runtime.dto';

@Controller('agent-runtime')
export class AgentRuntimeController {
  constructor(
    private readonly runtime: AgentRuntimeService,
    private readonly studio: AgentStudioService,
    private readonly memory: AgentMemoryService,
  ) {}

  @Get('studio/:id') settings(@Param('id', ParseUUIDPipe) id: string) {
    return this.studio.settings(id);
  }
  @Patch('studio/:id/role') role(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveRoleDto,
  ) {
    return this.studio.saveRole(id, dto);
  }
  @Post('studio/:id/preview') preview(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PreviewAgentDto,
  ) {
    return this.studio.preview(id, dto);
  }
  @Get('memory') memories(@Query('after') after?: string) {
    if (after !== undefined && !isUUID(after))
      throw new BadRequestException('Invalid memory cursor');
    return this.memory.list(after);
  }
  @Post('memory') createMemory(@Body() dto: SaveAgentMemoryDto) {
    return this.memory.save(dto);
  }
  @Patch('memory/:id') editMemory(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SaveAgentMemoryDto,
  ) {
    return this.memory.save(dto, id);
  }
  @Delete('memory/:id') archiveMemory(@Param('id', ParseUUIDPipe) id: string) {
    return this.memory.archive(id);
  }

  @Post('run') run(@Body() dto: RunAgentDto) {
    return this.runtime.run(dto);
  }
  @Get('runs') findAll() {
    return this.runtime.findAll();
  }
  @Get('runs/:id') findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.runtime.findOne(id);
  }
}
