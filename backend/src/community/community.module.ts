import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { PublishingModule } from '../publishing/publishing.module';
import { ModelRouterModule } from '../model-router/model-router.module';
import { InstagramCommunityService } from './instagram-community.service';
import { InstagramCommunityController } from './instagram-community.controller';
import { BotMenuService } from './bot-menu.service';
import { BotMenuController } from './bot-menu.controller';
import { TelegramCommunityService } from './telegram-community.service';
import { TelegramCommunityController } from './telegram-community.controller';
import { ZernioWebhookService } from './zernio-webhook.service';
@Module({ imports: [DatabaseModule, PublishingModule, ModelRouterModule], controllers: [TelegramCommunityController, BotMenuController, InstagramCommunityController], providers: [TelegramCommunityService, BotMenuService, InstagramCommunityService, ZernioWebhookService], exports: [TelegramCommunityService] })
export class CommunityModule {}
