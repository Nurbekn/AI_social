import { Controller, Get, Patch, Body } from '@nestjs/common';
import { IsBoolean, IsOptional, IsUUID } from 'class-validator';
import { TelegramCommunityService } from './telegram-community.service';
class CommunitySettingsDto {
  @IsBoolean() enabled!: boolean;
  @IsBoolean() privateDM!: boolean;
  @IsUUID() brandId!: string;
  @IsOptional() @IsBoolean() secretaryMode?: boolean;
}
@Controller('community/telegram')
export class TelegramCommunityController {
  constructor(private readonly community: TelegramCommunityService) {}
  @Get() settings() { return this.community.settings(); }
  @Patch() update(@Body() dto: CommunitySettingsDto) { return this.community.update(dto.enabled, dto.privateDM, dto.brandId, dto.secretaryMode); }
}
