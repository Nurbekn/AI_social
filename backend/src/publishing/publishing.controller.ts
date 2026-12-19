import {
  Body,
  Controller,
  Get,
  Header,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  BadRequestException,
  StreamableFile,
} from '@nestjs/common';
import { IsIn, IsString, MaxLength } from 'class-validator';
import { IntegrationSettingsService } from './integration-settings.service';
import { PublicationMediaService } from './publication-media.service';
import { TelegramService } from './telegram.service';
import { InstagramService } from './instagram.service';
import { PublishingService } from './publishing.service';
import { AutonomyService } from './autonomy.service';
import {
  PublishTelegramDto,
  SetPublicationMediaDto,
  PublishInstagramDto,
  UpdateModeDto,
  EmergencyStopDto,
  ReconcilePublicationDto,
  RetryPublicationDto,
} from './publishing.dto';
class UpdateIntegrationTargetDto {
  @IsIn(['telegram', 'instagram']) platform!: 'telegram' | 'instagram';
  @IsString() @MaxLength(100) targetId!: string;
}
@Controller('publishing')
export class PublishingController {
  constructor(
    private readonly telegram: TelegramService,
    private readonly instagram: InstagramService,
    private readonly publishing: PublishingService,
    private readonly autonomy: AutonomyService,
    private readonly media: PublicationMediaService,
    private readonly integrations: IntegrationSettingsService,
  ) {}
  @Get('targets') targets() { return this.integrations.get(); }
  @Patch('targets') updateTarget(@Body() dto: UpdateIntegrationTargetDto) { return this.integrations.update(dto.platform, dto.targetId.trim()); }
  @Patch('drafts/:id/media')
  attachMedia(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SetPublicationMediaDto,
  ) {
    return this.media.attach(id, dto.expectedRevision, dto);
  }

  @Get('drafts/:id/preflight')
  async preflight(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('platform') platform: string,
  ) {
    if (platform !== 'telegram' && platform !== 'instagram')
      throw new BadRequestException('Unsupported platform');
    const media = await this.media.prepare(id, platform);
    return {
      status: 'MEDIA_VALIDATED',
      platform,
      kind: media.kind,
      caption: media.caption,
      itemCount:
        media.kind === 'images'
          ? media.images.length
          : media.kind === 'video'
            ? 1
            : 0,
    };
  }

  @Get('drafts/:id/history')
  draftHistory(@Param('id', ParseUUIDPipe) id: string) {
    return this.publishing.draftHistory(id);
  }

  @Get('capabilities')
  capabilities() {
    return {
      schedulerEnabled: process.env.ENABLE_LOCAL_SCHEDULER === 'true',
      telegramEnabled: process.env.ENABLE_TELEGRAM_PUBLISHING === 'true',
      instagramEnabled: process.env.ENABLE_ZERNIO_PUBLISHING === 'true',
      autonomousEnabled: process.env.ENABLE_AUTONOMOUS_PUBLISHING === 'true',
    };
  }

  @Get('diagnostics')
  diagnostics() {
    return this.publishing.diagnostics();
  }

  @Get('telegram/status') telegramStatus() {
    return this.telegram.status();
  }
  @Get('telegram/bot') telegramBot() {
    return this.telegram.getBotIdentity();
  }
  @Get('instagram/status') instagramStatus() {
    return this.instagram.status();
  }
  @Get('instagram/inbox') instagramInbox() {
    return this.instagram.inboxOverview();
  }
  @Get('instagram/inbox/comments/:postId')
  instagramComments(@Param('postId') postId: string) {
    if (!/^[a-zA-Z0-9_-]{1,150}$/.test(postId))
      throw new BadRequestException('Invalid post ID');
    return this.instagram.inboxComments(postId);
  }
  @Get('instagram/accounts') instagramAccounts() {
    return this.instagram.accounts();
  }
  @Post('instagram/:id') publishInstagram(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PublishInstagramDto,
  ) {
    return this.publishing.publishInstagram(
      id,
      dto.expectedRevision,
      dto.confirmedTarget,
    );
  }
  @Get('instagram/image/:id')
  @Header('Cache-Control', 'no-store')
  async instagramImage(@Param('id', ParseUUIDPipe) id: string) {
    return new StreamableFile(await this.instagram.prepareImage(id), {
      type: 'image/jpeg',
    });
  }
  @Post('telegram/:id') publish(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: PublishTelegramDto,
  ) {
    return this.publishing.publishTelegram(
      id,
      dto.expectedRevision,
      dto.confirmedTarget,
    );
  }
  @Post('history/:id/retry')
  retry(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RetryPublicationDto,
  ) {
    return this.publishing.retry(id, dto.attemptId);
  }
  @Post('history/:id/reconcile')
  reconcile(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ReconcilePublicationDto,
  ) {
    return this.publishing.reconcile(id, dto.telegramMessageId);
  }
  @Patch('emergency-stop')
  setEmergencyStop(@Body() dto: EmergencyStopDto) {
    return this.autonomy.setEmergencyStop(dto.stopped, dto.expectedRevision);
  }
  @Get('history') history() {
    return this.publishing.list();
  }
  @Get('policy') policy() {
    return this.autonomy.getPolicy();
  }
  @Patch('policy') updatePolicy(@Body() dto: UpdateModeDto) {
    return this.autonomy.updateMode(
      dto.mode,
      dto.expectedRevision,
      dto.dailyPostLimit,
      dto.autoPublish,
    );
  }
}
