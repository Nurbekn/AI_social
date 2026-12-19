import { Module } from '@nestjs/common';
import { AudioModule } from '../audio/audio.module';
import { CreativeModule } from '../creative/creative.module';
import { DatabaseModule } from '../database/database.module';
import { ModelRouterModule } from '../model-router/model-router.module';
import { PublishingModule } from '../publishing/publishing.module';
import { VideoService } from './video.service';
import { VideoController } from './video.controller';
import { FlowPromptsService } from './flow-prompts';
import { ElevenLabsService } from './elevenlabs.service';
import { InstagramDailyService } from './instagram-daily.service';

@Module({
  imports: [DatabaseModule, AudioModule, CreativeModule, ModelRouterModule, PublishingModule],
  providers: [VideoService, FlowPromptsService, ElevenLabsService, InstagramDailyService],
  controllers: [VideoController],
  exports: [VideoService, FlowPromptsService, InstagramDailyService],
})
export class VideoModule {}
