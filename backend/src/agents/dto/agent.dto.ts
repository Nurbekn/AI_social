import { Type } from 'class-transformer';
import {
  IsString,
  IsOptional,
  IsArray,
  ArrayMaxSize,
  ValidateNested,
  IsDateString,
  IsEnum,
  IsInt,
  Min,
  MaxLength,
  Matches,
} from 'class-validator';
import { ModelPreference } from '../../generated/prisma/enums';

export class CreateAgentDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(1500)
  @IsString({ each: true })
  @MaxLength(3000, { each: true })
  responsibilities?: string[];

  @IsString()
  @Matches(/\S/)
  @MaxLength(100)
  name!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(2000)
  description!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(100)
  department!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(12000)
  systemPrompt!: string;

  @IsEnum(ModelPreference)
  model!: ModelPreference;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  modelId?: string | null;
}

export class UpdateAgentModelDto {
  @IsEnum(ModelPreference)
  model!: ModelPreference;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  modelId?: string | null;
}

export class UpdatePromptDto {
  @IsOptional()
  @IsEnum(ModelPreference)
  model?: ModelPreference;

  @IsString()
  @Matches(/\S/)
  @MaxLength(12000)
  systemPrompt!: string;

  @IsInt()
  @Min(1)
  expectedRevision!: number;
}

export class RestorePromptDto {
  @IsInt()
  @Min(1)
  revision!: number;

  @IsInt()
  @Min(1)
  expectedRevision!: number;
}

class LegacyPromptDto {
  @IsString()
  @Matches(/\S/)
  @MaxLength(12000)
  prompt!: string;

  @IsDateString()
  savedAt!: string;
}

export class ImportAgentDto extends CreateAgentDto {
  @IsString()
  @Matches(/^(?:[a-z0-9]+-)*[a-z0-9]+$/)
  @MaxLength(100)
  legacyKey!: string;

  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => LegacyPromptDto)
  history!: LegacyPromptDto[];
}
