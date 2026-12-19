import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';

export class BrandResearchDto {
  @IsInt() @Min(1) expectedRevision!: number;
  @IsOptional() @IsString() @MaxLength(1000) purpose?: string;
  @IsOptional() @Matches(/^[A-Z]{2}$/) region?: string;
  @IsOptional() @IsString() @MaxLength(1000) differentiation?: string;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(10)
  @IsString({ each: true })
  @MaxLength(60, { each: true })
  formats?: string[];
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(12)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  priorities?: string[];
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  trustedSourceIds?: string[];
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  excludedSourceIds?: string[];
}

export type BrandResearch = Omit<BrandResearchDto, 'expectedRevision'>;

export function brandResearch(value: unknown): BrandResearch {
  // This field is owner-written through BrandResearchDto.
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value
    : {};
}
