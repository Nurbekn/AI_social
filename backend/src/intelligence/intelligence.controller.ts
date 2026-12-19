import {
  Controller,
  BadRequestException,
  Query,
  Get,
  Post,
  Body,
  Param,
  ParseUUIDPipe,
  Patch,
} from '@nestjs/common';
import { IntelligenceService } from './intelligence.service';
import { GrowthPlanningService } from './growth-planning.service';
import { MetricsSyncService } from './metrics-sync.service';
import { GrowthSyncDto } from './growth.controller';
import {
  AssignExperimentDto,
  AudienceLearningDto,
  AudienceSnapshotDto,
  BrandDto,
  CommunityPolicyDto,
  CommunityReplyDto,
  CommunitySignalDto,
  ExperimentActionDto,
  ExperimentDto,
  RecordMetricDto,
  PublicationAnalyticsDto,
} from './intelligence.dto';

@Controller('intelligence')
export class IntelligenceController {
  constructor(
    private readonly intelligence: IntelligenceService,
    private readonly growthPlanning: GrowthPlanningService,
    private readonly metricsSync: MetricsSyncService,
  ) {}

  @Post('metrics') record(@Body() dto: RecordMetricDto) {
    return this.intelligence.recordMetric(dto);
  }
  @Get('growth') growth() {
    return this.intelligence.growthReport();
  }
  @Get('growth/report') report(
    @Query('period') period: string,
    @Query('brandId') brandId?: string,
    @Query('platform') platform?: string,
    @Query('topic') topic?: string,
    @Query('format') format?: string,
  ) {
    if (period !== '7' && period !== '30' && period !== '90')
      throw new BadRequestException('Invalid period');
    return this.intelligence.publicationReport(Number(period) as 7 | 30 | 90, {
      brandId,
      platform,
      topic,
      format,
    });
  }

  @Post('growth/sync') sync(@Body() dto: GrowthSyncDto = {}) {
    return this.metricsSync.syncAll({
      platform: dto?.platform ?? 'all',
      brandId: dto?.brandId,
    });
  }
  @Post('growth/:requestId/analyze') analyze(
    @Param('requestId', ParseUUIDPipe) requestId: string,
    @Query('brandId') brandId?: string,
  ) {
    return this.intelligence.analyzeGrowth(requestId, brandId);
  }
  @Post('growth/audience/telegram') collect(@Body() dto: BrandDto) {
    return this.growthPlanning.collectTelegram(dto.brandId);
  }
  @Post('metrics/instagram') collectInstagram(
    @Body() dto: PublicationAnalyticsDto,
  ) {
    return this.growthPlanning.collectInstagram(dto.brandId, dto.publicationId);
  }
  @Post('growth/audience') audienceSnapshot(@Body() dto: AudienceSnapshotDto) {
    return this.growthPlanning.importAudience(dto);
  }
  @Post('growth/strategy') strategy(@Body() dto: BrandDto) {
    return this.growthPlanning.strategy(dto.brandId);
  }
  @Post('growth/strategy/:id/approve') approve(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.growthPlanning.approveStrategy(id);
  }
  @Post('growth/experiments') experiment(@Body() dto: ExperimentDto) {
    return this.growthPlanning.experiment(dto);
  }
  @Post('growth/experiments/:id/publications') assign(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AssignExperimentDto,
  ) {
    return this.growthPlanning.assign(id, dto);
  }
  @Patch('growth/experiments/:id') experimentAction(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ExperimentActionDto,
  ) {
    return this.growthPlanning.experimentAction(id, dto.action);
  }
  @Post('community/signals') importSignal(@Body() dto: CommunitySignalDto) {
    return this.growthPlanning.importSignal(dto);
  }
  @Get('community/:brandId') audience(
    @Param('brandId', ParseUUIDPipe) id: string,
  ) {
    return this.growthPlanning.audience(id);
  }
  @Patch('community/:brandId/learning') learning(
    @Param('brandId', ParseUUIDPipe) id: string,
    @Body() dto: AudienceLearningDto,
  ) {
    return this.growthPlanning.setAudienceLearning(id, dto.enabled);
  }
  @Patch('community/:brandId/policy') policy(
    @Param('brandId', ParseUUIDPipe) id: string,
    @Body() dto: CommunityPolicyDto,
  ) {
    return this.growthPlanning.policy(id, dto.mode);
  }
  @Post('community/signals/:id/accept') accept(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.growthPlanning.acceptFeedback(id);
  }
  @Post('community/replies/:id/approve') approveReply(
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.growthPlanning.approveReply(id);
  }
  @Post('community/reply') reply(@Body() dto: CommunityReplyDto) {
    return this.intelligence.communityReply(dto);
  }
}
