import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsISO8601,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const officeKinds = [
  'briefing',
  'meeting',
  'opportunities',
  'reserve',
  'event',
  'creative',
  'research',
  'growth-review',
  'growth-analytics',
  'growth-experiments',
] as const;
export const inboxStates = [
  'unread',
  'read',
  'acknowledged',
  'resolved',
  'archived',
] as const;

export class OfficeScheduleDto {
  @IsIn(officeKinds) kind!: (typeof officeKinds)[number];
  @IsOptional() @IsUUID() brandId?: string;
  @Matches(/^\d{4}-\d{2}-\d{2}$/) day!: string;
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/) clock!: string;
  @IsIn([0, 1, 7]) repeatDays!: number;
  @IsIn(['en', 'uz']) language!: 'en' | 'uz';
  @IsOptional() @IsString() @MaxLength(200) objective?: string;
}

export class BrandOfficeDto {
  @IsInt() @Min(0) revision!: number;
  @IsIn(['COPILOT', 'AUTONOMOUS']) mode!: 'COPILOT' | 'AUTONOMOUS';
  @IsBoolean() paused!: boolean;
  @IsInt() @Min(0) @Max(20) reserveTarget!: number;
  @IsInt() @Min(1) @Max(30) freshnessDays!: number;
  @IsInt() @Min(1) @Max(10) dailyPostLimit!: number;
  @IsIn(['telegram', 'instagram']) channel!: 'telegram' | 'instagram';
  @IsIn(['en', 'uz']) language!: 'en' | 'uz';
  @IsInt() @Min(0) @Max(20) dailyWorkflowBudget!: number;
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @MaxLength(40, { each: true })
  preferredFormats?: string[];
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @MaxLength(80, { each: true })
  priorityTopics?: string[];
  @IsOptional() @IsBoolean() preferEvergreen?: boolean;
}

export class OfficeInboxDto {
  @IsIn(inboxStates) status!: (typeof inboxStates)[number];
  @IsOptional() @IsISO8601({ strict: true }) snoozedUntil?: string;
}

export class BrandOnboardingDto {
  @IsString() @MinLength(3) @MaxLength(100) name!: string;
  @IsString() @MinLength(10) @MaxLength(2500) description!: string;
  @IsIn(['en', 'uz']) language!: 'en' | 'uz';
}

export class OfficeBlackoutDto {
  @IsISO8601({ strict: true }) startsAt!: string;
  @IsISO8601({ strict: true }) endsAt!: string;
}

export class DraftHoldDto {
  @IsBoolean() held!: boolean;
  @IsInt() @Min(1) revision!: number;
}

export class OfficePauseDto {
  @IsBoolean()
  paused!: boolean;
}
