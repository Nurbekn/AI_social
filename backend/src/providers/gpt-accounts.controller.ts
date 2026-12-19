import { Controller, Get, Post, Param, ParseUUIDPipe } from '@nestjs/common';
import { GptAccountsService } from './gpt-accounts.service';

@Controller('providers/gpt')
export class GptAccountsController {
  constructor(private readonly accounts: GptAccountsService) {}

  @Get('status')
  status() {
    return this.accounts.getStatus();
  }

  @Get('profiles')
  profiles() {
    return this.accounts.listProfiles();
  }

  @Get('models')
  models() {
    return this.accounts.listModels();
  }

  @Post('connect')
  connect() {
    return this.accounts.connect();
  }

  @Post('accounts/add')
  addAccount() {
    return this.accounts.connect(true);
  }

  @Post('profiles/:id/select')
  select(@Param('id', ParseUUIDPipe) id: string) {
    return this.accounts.selectProfile(id);
  }

  @Post('disconnect')
  disconnect() {
    return this.accounts.disconnect();
  }

  @Post('usage/confirm')
  confirmUsage() {
    return this.accounts.confirmUsage();
  }
}
