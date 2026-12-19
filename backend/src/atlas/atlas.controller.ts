import { Body, Controller, Get, HttpCode, Param, Post, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ToolRegistryService } from '../tool-registry/tool-registry.service';
import { AtlasService } from './atlas.service';
import { AtlasCommandDto, PromptProposalDto } from './atlas.dto';

@Controller('atlas')
export class AtlasController {
  constructor(
    private readonly tools: ToolRegistryService,
    private readonly atlas: AtlasService,
  ) {}

  @Get('tools')
  getTools() {
    return [...this.tools.listDefinitions(), ...this.tools.ownerDefinitions()];
  }

  @Post('plan')
  plan(@Body() dto: AtlasCommandDto) {
    return this.atlas.plan(dto);
  }

  @Post('stream')
  @HttpCode(200)
  async stream(@Body() dto: AtlasCommandDto, @Res() res: Response) {
    res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();
    try {
      await this.atlas.stream(dto, (event) => {
        if (!res.writableEnded) {
          res.write(`data: ${JSON.stringify(event)}\n\n`);
        }
      });
    } finally {
      if (!res.writableEnded) res.end();
    }
  }

  @Get('conversations/:id')
  getHistory(@Param('id') id: string) {
    return this.atlas.getHistory(id);
  }

  @Post('prompt-proposals')
  proposePrompt(@Body() dto: PromptProposalDto) {
    return this.atlas.proposePrompt(dto);
  }
}
