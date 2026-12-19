import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsIn,
  IsISO8601,
  IsInt,
  Min,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

export class CreateMemoryDto {
  @IsUUID() brandId!: string;
  @IsIn(['preference', 'lesson', 'fact', 'rule']) category!: string;
  @IsString() @Matches(/\S/) @MaxLength(500) content!: string;
}

export class CreateAgentJobDto {
  @IsUUID() agentId!: string;
  @IsUUID() brandId!: string;
  @IsString() @Matches(/\S/) @MaxLength(4000) task!: string;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @ArrayUnique()
  @IsUUID('4', { each: true })
  noteIds?: string[];
  @IsISO8601({ strict: true })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/)
  runAt!: string;
}

export class CreateResearchJobDto {
  @IsISO8601({ strict: true })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/)
  runAt!: string;
  @IsBoolean() autoRun!: boolean;
}

export class CreatePublishJobDto {
  @IsUUID() draftId!: string;
  @IsInt() @Min(1) draftRevision!: number;
  @IsInt() @Min(1) policyRevision!: number;
  @IsString() @Matches(/^-100\d+$/) targetId!: string;
  @IsISO8601({ strict: true })
  @Matches(/(?:Z|[+-]\d{2}:\d{2})$/)
  runAt!: string;
}
