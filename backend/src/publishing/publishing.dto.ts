import {
  IsBoolean,
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  ValidateIf,
  Matches,
  Min,
  Max,
} from 'class-validator';
export class PublishTelegramDto {
  @IsInt() @Min(1) expectedRevision!: number;
  @IsString() @Matches(/^-100\d+$/) confirmedTarget!: string;
}
export class PublishInstagramDto {
  @IsInt() @Min(1) expectedRevision!: number;
  @IsString() @Matches(/^[a-zA-Z0-9_-]{1,100}$/) confirmedTarget!: string;
}
export class UpdateModeDto {
  @IsBoolean() autoPublish!: boolean;
  @IsIn(['COPILOT', 'AUTONOMOUS']) mode!: 'COPILOT' | 'AUTONOMOUS';
  @IsInt() @Min(1) expectedRevision!: number;
  @IsInt() @Min(1) @Max(10) dailyPostLimit!: number;
}

export class EmergencyStopDto {
  @IsBoolean() stopped!: boolean;
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsInt()
  @Min(1)
  expectedRevision?: number;
}

export class RetryPublicationDto {
  @IsUUID() attemptId!: string;
}

export class ReconcilePublicationDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @Matches(/^[1-9]\d{0,15}$/)
  telegramMessageId?: string;
}

export class SetPublicationMediaDto {
  @IsInt() @Min(1) expectedRevision!: number;
  @IsIn(['studio', 'text', 'image']) mode!: 'studio' | 'text' | 'image';
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsUUID()
  projectId?: string;
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsUUID()
  taskId?: string;
}
