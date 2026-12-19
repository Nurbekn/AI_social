import { Controller, Get } from '@nestjs/common';
import { CodexService } from './codex.service';

@Controller('codex')
export class CodexController {
  constructor(private readonly codex: CodexService) {}

  @Get('quota')
  getQuota() {
    return this.codex.getQuota();
  }
}
