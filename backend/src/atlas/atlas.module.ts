import { Module } from '@nestjs/common';
import { ToolRegistryModule } from '../tool-registry/tool-registry.module';
import { AtlasController } from './atlas.controller';
import { DatabaseModule } from '../database/database.module';
import { ModelRouterModule } from '../model-router/model-router.module';
import { AtlasService } from './atlas.service';
import { AtlasToolsService } from './atlas-tools';
import { ContextModule } from '../context/context.module';
import { ContentModule } from '../content/content.module';
import { CreativeModule } from '../creative/creative.module';
import { PublishingModule } from '../publishing/publishing.module';
import { AtlasCommandModule } from '../atlas-command/atlas-command.module';

@Module({
  imports: [
    ToolRegistryModule,
    DatabaseModule,
    ModelRouterModule,
    ContextModule,
    ContentModule,
    CreativeModule,
    PublishingModule,
    AtlasCommandModule,
  ],
  controllers: [AtlasController],
  providers: [AtlasService, AtlasToolsService],
  exports: [AtlasService],
})
export class AtlasModule {}
