import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ModelRouterModule } from '../model-router/model-router.module';
import { ResearchModule } from '../research/research.module';
import { DraftImageController } from './draft-image.controller';
import { DraftImageService } from './draft-image.service';
import {
  IMAGE_PROVIDERS,
  ImageGenerationService,
} from './image-generation.service';
import { CreativeService } from './creative.service';
import { CreativeController } from './creative.controller';
import { CloudflareImageProvider } from './cloudflare-image.provider';
import { ImagePolishService } from './image-polish.service';
import { RealMediaService } from './real-media.service';

@Module({
  imports: [DatabaseModule, ModelRouterModule, ResearchModule],
  controllers: [CreativeController, DraftImageController],
  providers: [
    CreativeService,
    DraftImageService,
    ImageGenerationService,
    ImagePolishService,
    RealMediaService,
    { provide: IMAGE_PROVIDERS, useFactory: () => [new CloudflareImageProvider()] },
  ],
  exports: [
    CreativeService,
    DraftImageService,
    ImageGenerationService,
    ImagePolishService,
    RealMediaService,
  ],
})
export class CreativeModule {}
