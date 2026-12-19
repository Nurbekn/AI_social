import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { SetupService } from './setup.service';
import { SetupDto, UpdateChannelSchedulesDto } from './setup.dto';

@Controller('setup')
export class SetupController {
  constructor(private readonly setup: SetupService) {}
  @Get() status() { return this.setup.status(); }
  @Patch('schedules') schedules(@Body() dto: UpdateChannelSchedulesDto) { return this.setup.updateSchedules(dto); }
  @Post('check') check(@Body() dto: SetupDto) { return this.setup.check(dto); }
  @Post('start') start(@Body() dto: SetupDto) { return this.setup.start(dto); }
}
