import {
  IsInt,
  Min,
  IsOptional,
  IsObject,
  IsUUID,
  IsString,
  IsIn,
  Matches,
  MaxLength,
} from 'class-validator';

export class ContentWorkflowDto {
  @IsUUID()
  copywriterRequestId!: string;

  @IsUUID()
  designerRequestId!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(1000)
  topic!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(32)
  brand!: string;

  @IsIn(['square', 'portrait'])
  format!: 'square' | 'portrait';
}

import { mediaChoices, type ContentMedia, type EditorialChannel, type EditorialLanguage } from './content-production';

export class OwnerProductionDto {
  @IsUUID()
  requestId!: string;

  @IsUUID()
  brandId!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(400)
  topic!: string;

  @IsIn(['telegram', 'instagram'])
  channel!: EditorialChannel;

  @IsIn(['uz', 'en'])
  language!: EditorialLanguage;

  @IsIn(['auto', ...mediaChoices])
  media!: ContentMedia;
}

export class PrepareVisualDto {
  @IsUUID()
  requestId!: string;

  @IsIn(['brief', 'prompt'])
  mode!: 'brief' | 'prompt';
}

export class EditVisualDto {
  @IsInt()
  @Min(1)
  expectedRevision!: number;

  @IsOptional()
  @IsObject()
  brief?: object;

  @IsOptional()
  @IsString()
  @MaxLength(850)
  imagePrompt?: string;
}
