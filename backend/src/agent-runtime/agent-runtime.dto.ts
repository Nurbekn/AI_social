import {
  IsOptional,
  IsInt,
  Min,
  IsArray,
  ArrayMaxSize,
  ArrayUnique,
  IsIn,
  IsUUID,
  IsString,
  Matches,
  MaxLength,
} from 'class-validator';

export class RunAgentDto {
  @IsOptional()
  @IsUUID()
  brandId?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @ArrayUnique()
  @IsUUID(undefined, { each: true })
  previousRunIds?: string[];

  @IsOptional()
  @IsIn(['auto', 'gpt', 'gemini'])
  preference?: 'auto' | 'gpt' | 'gemini';

  @IsUUID()
  requestId!: string;

  @IsUUID()
  agentId!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(8000)
  task!: string;
}

export class PreviewAgentDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(8000)
  task!: string;

  @IsOptional()
  @IsString()
  @Matches(/\S/)
  @MaxLength(12000)
  systemPrompt?: string;

  @IsOptional()
  @IsUUID()
  brandId?: string;
}

export class SaveRoleDto {
  @IsInt()
  @Min(1)
  expectedRevision!: number;

  @IsString()
  @Matches(/\S/)
  @MaxLength(300)
  personality!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(2000)
  remit!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(500)
  deliverable!: string;
}

export class SaveAgentMemoryDto {
  @IsOptional()
  @IsUUID()
  agentId?: string;

  @IsOptional()
  @IsUUID()
  brandId?: string;

  @IsIn(['knowledge', 'preference', 'lesson', 'work'])
  kind!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(2000)
  content!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(500)
  provenance!: string;
}
