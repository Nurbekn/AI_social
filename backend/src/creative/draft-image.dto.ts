import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  Min,
} from 'class-validator';
import type { WatermarkPosition } from './image-normalization';

export class ImageRequestDto {
  @IsUUID()
  requestId!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  expectedRevision!: number;

  @IsOptional()
  @IsString()
  @MaxLength(32)
  watermark?: string;

  @IsOptional()
  @IsIn(['top-left', 'top-right', 'bottom-left', 'bottom-right'])
  watermarkPosition?: WatermarkPosition;
}

export class PrepareImageDto extends ImageRequestDto {
  @IsIn(['GENERATED', 'SOURCE', 'RENDERED'])
  kind!: 'GENERATED' | 'SOURCE' | 'RENDERED';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  sourceUrl?: string;

  @IsOptional()
  @IsBoolean()
  rightsConfirmed?: boolean;
}
