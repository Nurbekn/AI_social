import { Module } from '@nestjs/common';
import { CodexService } from './codex.service';
import { CodexController } from './codex.controller';

@Module({
  providers: [CodexService],
  controllers: [CodexController],
  exports: [CodexService],
})
export class CodexModule {}
