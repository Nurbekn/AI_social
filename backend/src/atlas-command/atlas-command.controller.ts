import {
  Controller,
  Get,
  Post,
  Query,
  Body,
  BadRequestException,
  Param,
  ParseUUIDPipe,
} from '@nestjs/common';
import { AtlasCommandService } from './atlas-command.service';
import { OfficeService } from './office.service';
import { AtlasCommandDto } from './command.dto';

import { WorkflowService } from '../orchestration/workflow.service';

@Controller('atlas')
export class AtlasCommandController {
  constructor(
    private readonly commands: AtlasCommandService,
    private readonly office: OfficeService,
    private readonly workflows: WorkflowService,
  ) {}
  @Post('commands/plan') plan(@Body() dto: AtlasCommandDto) {
    return this.commands.plan(dto);
  }
  @Post('commands/:id/confirm') confirm(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.commands.confirm(id);
  }
  @Post('commands/:id/cancel') cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.commands.cancel(id);
  }
  @Post('workflow-tasks/:id/:action')
  controlTask(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('action') action: string,
  ) {
    if (action !== 'pause' && action !== 'cancel' && action !== 'retry')
      throw new BadRequestException('Unknown workflow task action');
    return this.workflows.control(id, action);
  }

  @Post('workflows/:id/start')
  startWorkflow(@Param('id', ParseUUIDPipe) id: string) {
    return this.workflows.start(id);
  }

  @Get('workflows/:id')
  workflow(@Param('id', ParseUUIDPipe) id: string) {
    return this.workflows.inspect(id);
  }

  @Get('planner')
  planner(@Query('date') date: string) {
    return this.office.planner(date);
  }

  @Get('office') overview() {
    return this.office.overview();
  }
  @Get('inbox') inbox() {
    return this.office.inbox();
  }
}
