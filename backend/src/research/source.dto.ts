import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class SourceDto {
  @IsString() @Length(2, 120) @Matches(/\S/) name!: string;
  @IsString() @MaxLength(2000) url!: string;
  @IsIn(['RSS', 'PAGE', 'GITHUB_RELEASES']) adapter!:
    'RSS' | 'PAGE' | 'GITHUB_RELEASES';
  @IsIn(['INDUSTRY', 'COMPETITOR', 'LOCAL', 'EVERGREEN']) category!:
    'INDUSTRY' | 'COMPETITOR' | 'LOCAL' | 'EVERGREEN';
  @IsOptional() @Matches(/^[a-z]{2,3}(?:-[A-Z]{2})?$/) language?: string;
  @IsOptional() @Matches(/^[A-Z]{2}$/) region?: string;
  @IsOptional() @IsInt() @Min(1) @Max(720) freshnessHours?: number;
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  tags?: string[];
}

export class EventDto {
  @IsString() @MaxLength(2000) url!: string;
  @IsString() @Length(2, 120) @Matches(/\S/) title!: string;
  @IsString() @MaxLength(1200) summary!: string;
  @IsString() @Length(10, 10) date!: string;
  @IsOptional() @Matches(/^[A-Z]{2}$/) region?: string;
  @IsOptional() @Matches(/^[a-z]{2,3}(?:-[A-Z]{2})?$/) language?: string;
}

export class SourceBatchDto {
  @IsArray()
  @ArrayMaxSize(12)
  @ValidateNested({ each: true })
  @Type(() => SourceDto)
  sources!: SourceDto[];
}

export class SourceSettingsDto {
  @IsOptional() @IsString() @Length(2, 120) @Matches(/\S/) name?: string;
  @IsOptional() @Matches(/^[a-z]{2,3}(?:-[A-Z]{2})?$/) language?: string | null;
  @IsOptional() @Matches(/^[A-Z]{2}$/) region?: string | null;
  @IsOptional() @IsInt() @Min(1) @Max(720) freshnessHours?: number;
  @IsOptional()
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  tags?: string[];
}
