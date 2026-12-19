import { Body, Controller, Get, Post } from '@nestjs/common';
import { IsIn, IsOptional, IsUUID } from 'class-validator';
import { MetricsSyncService } from './metrics-sync.service';

export class GrowthSyncDto {
  @IsOptional()
  @IsIn(['telegram', 'instagram', 'all'])
  platform?: 'telegram' | 'instagram' | 'all';

  @IsOptional()
  @IsUUID()
  brandId?: string;
}

@Controller('growth')
export class GrowthController {
  constructor(private readonly syncService: MetricsSyncService) {}

  @Post('sync')
  sync(@Body() dto: GrowthSyncDto = {}) {
    return this.syncService.syncAll({
      platform: dto?.platform ?? 'all',
      brandId: dto?.brandId,
    });
  }

  @Get('sync/status')
  status() {
    return this.syncService.getStatus();
  }
}
