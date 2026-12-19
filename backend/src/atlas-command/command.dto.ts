import {
  IsUUID,
  IsString,
  IsIn,
  IsOptional,
  Matches,
  MaxLength,
} from 'class-validator';

export class AtlasCommandDto {
  @IsUUID() requestId!: string;
  @IsString() @Matches(/\S/) @MaxLength(2000) message!: string;
  @IsOptional() @IsIn(['auto', 'gpt', 'gemini']) model?:
    'auto' | 'gpt' | 'gemini';
}
