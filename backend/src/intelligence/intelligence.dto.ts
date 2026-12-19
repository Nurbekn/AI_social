import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsISO8601,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const platforms = ['telegram', 'instagram'] as const;
export const experimentMetrics = [
  'views',
  'reach',
  'reactions',
  'comments',
  'shares',
  'saves',
  'videoViews',
  'watchSeconds',
  'retentionPercent',
] as const;

export class RecordMetricDto {
  @IsUUID() draftId!: string;
  @IsIn(platforms) platform!: (typeof platforms)[number];
  @IsOptional() @IsUUID() publicationId?: string;
  @IsOptional() @IsISO8601({ strict: true }) capturedAt?: string;
  @IsOptional() @IsString() @MaxLength(200) provenance?: string;
  @IsOptional() @IsInt() @Min(0) @Max(2147483647) views?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(2147483647) reactions?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(2147483647) comments?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(2147483647) shares?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(2147483647) reach?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(2147483647) saves?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(2147483647) videoViews?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(2147483647) watchSeconds?: number | null;
  @IsOptional() @IsNumber() @Min(0) @Max(100) retentionPercent?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(2147483647) profileInteractions?:
    number | null;
}

export class BrandDto {
  @IsUUID() brandId!: string;
}
export class PublicationAnalyticsDto extends BrandDto {
  @IsUUID() publicationId!: string;
}
export class AudienceSnapshotDto extends BrandDto {
  @IsIn(platforms) platform!: (typeof platforms)[number];
  @IsString() @Matches(/\S/) @MaxLength(100) account!: string;
  @IsString() @Matches(/\S/) @MaxLength(200) provenance!: string;
  @IsInt() @Min(0) @Max(2147483647) followers!: number;
  @IsISO8601({ strict: true }) capturedAt!: string;
}
export class ExperimentDto extends BrandDto {
  @IsIn(platforms) platform!: (typeof platforms)[number];
  @IsString() @Matches(/\S/) @MaxLength(160) title!: string;
  @IsString() @Matches(/\S/) @MaxLength(500) hypothesis!: string;
  @IsIn(experimentMetrics) metric!: (typeof experimentMetrics)[number];
  @IsString() @Matches(/\S/) @MaxLength(300) baseline!: string;
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(4)
  @ArrayUnique()
  @Matches(/\S/, { each: true })
  @MaxLength(80, { each: true })
  variants!: string[];
  @IsInt() @Min(24) @Max(720) windowHours!: number;
  @IsInt() @Min(3) @Max(20) minimumSample!: number;
  @IsString() @MaxLength(500) confounders!: string;
}
export class AssignExperimentDto {
  @IsString() @MaxLength(80) variant!: string;
  @IsUUID() publicationId!: string;
}
export class ExperimentActionDto {
  @IsIn(['approve', 'evaluate', 'cancel']) action!:
    'approve' | 'evaluate' | 'cancel';
}
export class CommunitySignalDto extends BrandDto {
  @IsIn(platforms) platform!: (typeof platforms)[number];
  @IsString() @Matches(/\S/) @MaxLength(100) discussion!: string;
  @IsString() @Matches(/\S/) @MaxLength(100) externalId!: string;
  @IsOptional() @IsUUID() publicationId?: string;
  @IsISO8601({ strict: true }) occurredAt!: string;
  @IsIn(['question', 'request', 'feedback', 'correction', 'complaint', 'abuse'])
  category!: string;
  @IsString() @Matches(/\S/) @MaxLength(100) topic!: string;
  @IsString() @Matches(/\S/) @MaxLength(500) summary!: string;
}
export class CommunityPolicyDto {
  @IsIn(['disabled', 'suggestions', 'owner-approved', 'automatic'])
  mode!: string;
}
export class CommunityReplyDto extends BrandDto {
  @IsOptional() @IsUUID() signalId?: string;
  @IsUUID() requestId!: string;
  @IsIn(platforms) platform!: (typeof platforms)[number];
  @IsString() @Matches(/\S/) @MaxLength(2000) comment!: string;
}

export class AudienceLearningDto {
  @IsBoolean()
  enabled!: boolean;
}
