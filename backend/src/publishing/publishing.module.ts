import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { DatabaseModule } from '../database/database.module';
import { ContentModule } from '../content/content.module';
import { IntegrationSettingsService } from './integration-settings.service';
import { TelegramService } from './telegram.service';
import { InstagramService } from './instagram.service';
import { PublishingService } from './publishing.service';
import { AutonomyService } from './autonomy.service';
import { PublishingController } from './publishing.controller';
import { StudioModule } from '../studio/studio.module';
import { PublicationMediaService } from './publication-media.service';
@Module({
  imports: [DatabaseModule, ContentModule, AuditModule, StudioModule],
  providers: [
    TelegramService,
    IntegrationSettingsService,
    PublicationMediaService,
    InstagramService,
    PublishingService,
    AutonomyService,
  ],
  controllers: [PublishingController],
  exports: [
    PublishingService,
    AutonomyService,
    TelegramService,
    InstagramService,
  ],
})
export class PublishingModule {}
