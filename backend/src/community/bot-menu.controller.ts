import { Controller, Get, Patch, Post, Body } from '@nestjs/common';
import { BotMenuService } from './bot-menu.service';
@Controller('community/telegram/bot')
export class BotMenuController {
  constructor(private readonly botMenu: BotMenuService) {}
  @Get() settings() { return this.botMenu.settings(); }
  @Patch() update(@Body() body: unknown) { return this.botMenu.update(body); }
  @Post('commands') registerCommands() { return this.botMenu.registerCommands(); }
}
