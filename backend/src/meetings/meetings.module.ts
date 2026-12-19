import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ModelRouterModule } from '../model-router/model-router.module';
import { OrchestrationModule } from '../orchestration/orchestration.module';
import { MeetingsService } from './meetings.service';
import { MeetingsController } from './meetings.controller';

@Module({ imports: [DatabaseModule, ModelRouterModule, OrchestrationModule], controllers: [MeetingsController], providers: [MeetingsService], exports: [MeetingsService] })
export class MeetingsModule {}
