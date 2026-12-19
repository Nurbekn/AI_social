import { Body, Controller, Get, Patch, Post } from '@nestjs/common';
import { IsBoolean, IsUUID } from 'class-validator';
import { InstagramCommunityService } from './instagram-community.service';
class InstagramCommunityDto { @IsBoolean() enabled!: boolean; @IsUUID() brandId!: string; }
@Controller('community/instagram')
export class InstagramCommunityController {
  constructor(private readonly community: InstagramCommunityService) {}
  @Get() settings() { return this.community.settings(); }
  @Patch() update(@Body() dto: InstagramCommunityDto) { return this.community.update(dto.enabled, dto.brandId); }
  @Post('check') async check() { await this.community.tick(); return this.community.settings(); }
}
