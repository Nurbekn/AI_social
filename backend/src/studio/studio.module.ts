import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { CreativeModule } from '../creative/creative.module';
import { GoogleProvidersModule } from '../google-providers/google-providers.module';
import { StudioService } from './studio.service';
import { GoogleSpeechService } from './google-speech.service';

@Module({
  imports: [DatabaseModule, CreativeModule, GoogleProvidersModule],
  providers: [StudioService, GoogleSpeechService],
  exports: [StudioService],
})
export class StudioModule {}
