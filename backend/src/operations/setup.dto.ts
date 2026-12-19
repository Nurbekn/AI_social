import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsUUID,
  ArrayMinSize,
  ArrayMaxSize,
  ArrayUnique,
  ValidateNested,
  Matches,
  Min,
} from 'class-validator';
import { Type } from 'class-transformer';
import { scheduleClock } from './channel-schedules';
import { CreateBrandDto } from '../editorial/editorial.dto';

export class ChannelTimesDto {
  @IsIn(['telegram', 'instagram'])
  platform!: 'telegram' | 'instagram';

  @IsArray()
  @ArrayMaxSize(4)
  @ArrayUnique()
  @Matches(scheduleClock, { each: true })
  times!: string[];
}

export class ChannelSchedulesDto {
  @IsArray()
  @ArrayMaxSize(2)
  @ArrayUnique((schedule: ChannelTimesDto | null) => schedule?.platform)
  @ValidateNested({ each: true })
  @Type(() => ChannelTimesDto)
  schedules!: ChannelTimesDto[];
}

export class UpdateChannelSchedulesDto extends ChannelSchedulesDto {
  @IsInt()
  @Min(1)
  expectedRevision!: number;
}

export class SetupDto extends CreateBrandDto {
  @IsOptional()
  @IsUUID()
  brandId?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  expectedBrandRevision?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  expectedPolicyRevision?: number;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(2)
  @ArrayUnique()
  @IsIn(['telegram', 'instagram'], { each: true })
  channels!: Array<'telegram' | 'instagram'>;

  @IsIn(['telegram', 'instagram'])
  primaryChannel!: 'telegram' | 'instagram';

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(4)
  @ArrayUnique()
  @Matches(/^([01]\d|2[0-3]):[0-5]\d$/, { each: true })
  publishTimes!: string[];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(2)
  @ArrayUnique((schedule: ChannelTimesDto | null) => schedule?.platform)
  @ValidateNested({ each: true })
  @Type(() => ChannelTimesDto)
  schedules?: ChannelTimesDto[];

  @IsIn([3, 4, 5, 6])
  researchIntervalHours!: number;

  @IsIn(['COPILOT', 'AUTONOMOUS'])
  mode!: 'COPILOT' | 'AUTONOMOUS';

  @IsBoolean()
  resumeExisting!: boolean;

  @IsBoolean()
  allowTextOnly!: boolean;

  @IsBoolean()
  ownerAlerts!: boolean;

  @IsBoolean()
  autoRender!: boolean;
}
