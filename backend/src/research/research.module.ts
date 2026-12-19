import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { ResearchService } from './research.service';
import { TrendService } from './trend.service';
import { ResearchController } from './research.controller';

import { PublicFetchService } from './public-fetch.service';

import { MarketInsightsService } from './market-insights.service';
import { ResearchToolsService } from './research-tools.service';
import { GoogleProvidersModule } from '../google-providers/google-providers.module';
import { ResearchIntelligenceService } from './research-intelligence.service';

@Module({
  imports: [DatabaseModule, GoogleProvidersModule],
  providers: [
    ResearchService,
    TrendService,
    PublicFetchService,
    MarketInsightsService,
    ResearchToolsService,
    ResearchIntelligenceService,
  ],
  controllers: [ResearchController],
  exports: [
    PublicFetchService,
    ResearchService,
    TrendService,
    MarketInsightsService,
    ResearchToolsService,
    ResearchIntelligenceService,
  ],
})
export class ResearchModule {}
