import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { ResearchService } from './research.service';
import { TrendService } from './trend.service';
import { MarketInsightsService } from './market-insights.service';
import {
  EventDto,
  SourceDto,
  SourceBatchDto,
  SourceSettingsDto,
} from './source.dto';
import { BrandResearchDto } from './brand-research';

@Controller('research')
export class ResearchController {
  constructor(
    private readonly research: ResearchService,
    private readonly trends: TrendService,
    private readonly market: MarketInsightsService,
  ) {}

  @Post('collect') collect() {
    return this.research.collect();
  }
  @Get('items') items() {
    return this.research.list();
  }
  @Get('trends') rank(@Query('brandId') brandId?: string) {
    return this.trends.rank(this.brandId(brandId));
  }
  @Get('market') dashboard(@Query('brandId') brandId?: string) {
    return this.market.dashboard(this.brandId(brandId));
  }
  @Get('sources') sources() {
    return this.research.sources();
  }
  @Post('sources') propose(@Body() dto: SourceDto) {
    return this.research.propose(dto);
  }
  @Post('sources/batch')
  async proposeBatch(@Body() dto: SourceBatchDto) {
    return Promise.all(
      dto.sources.map(async (source) => {
        try {
          return {
            source: await this.research.propose(source),
            status: 'PROPOSED',
          };
        } catch {
          return {
            url: source.url,
            status: 'REJECTED',
            detail: 'Invalid or conflicting source',
          };
        }
      }),
    );
  }

  @Patch('sources/:id')
  settings(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: SourceSettingsDto,
  ) {
    return this.research.updateSettings(id, dto);
  }

  @Post('sources/:id/validate') validate(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.research.validate(id);
  }
  @Post('sources/:id/enable') enable(@Param('id', ParseUUIDPipe) id: string) {
    return this.research.setEnabled(id, true);
  }
  @Post('sources/:id/disable') disable(@Param('id', ParseUUIDPipe) id: string) {
    return this.research.setEnabled(id, false);
  }
  @Post('events') addEvent(@Body() dto: EventDto) {
    return this.research.addEvent(dto);
  }
  @Patch('brands/:id/preferences') preferences(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: BrandResearchDto,
  ) {
    return this.market.updateBrand(id, dto);
  }

  private brandId(id?: string) {
    if (id !== undefined && !isUUID(id))
      throw new BadRequestException('Invalid brand ID');
    return id;
  }
}
