import type { ReelLanguage } from './flow-prompts';
import { REEL_FORMAT_IDS, type ReelFormat } from './reel-formats';
import { IsString, Matches, IsNumber, Min, Max, IsIn, IsOptional, MaxLength } from 'class-validator';
import { Transform } from 'class-transformer';
import { MUSIC_STYLE_OPTIONS, type ReelMusicGenre } from './music-styles';

export class RenderClipDto {
  @IsString() @Matches(/^[a-zA-Z0-9_-]{1,80}\.mp4$/i) filename!: string;
  @IsNumber() @Min(0) @Max(86400) start!: number;
  @IsNumber() @Min(3) @Max(60) duration!: number;
  @IsIn(['vertical', 'horizontal', 'square']) format!:
    'vertical' | 'horizontal' | 'square';
}

export class FlowPromptsDto {
  @IsString() @Matches(/\S/) @MaxLength(600) topic!: string;
  @IsOptional() @IsIn([8, 16, 24, 32, 40, 48, 56, 64]) durationSec?: number;
  @IsOptional() @IsIn(['9:16', '16:9']) aspectRatio?: '9:16' | '16:9';
  @IsOptional() @IsString() @MaxLength(80) brand?: string;
  @IsOptional() @IsIn(['uz', 'en']) language?: ReelLanguage;
  @IsOptional() @IsString() @MaxLength(160) hook?: string;
  @IsOptional() @IsIn(['cold_open', 'question', 'contrarian']) hookStyle?: 'cold_open' | 'question' | 'contrarian';
  @IsOptional() @IsIn(REEL_FORMAT_IDS) format?: ReelFormat;
  @IsOptional() @IsIn(MUSIC_STYLE_OPTIONS) musicStyle?: 'auto' | ReelMusicGenre;
}

export class VoiceoverDto {
  @IsOptional() @IsIn(['uz', 'en']) language?: ReelLanguage;
  @IsString() @Matches(/\S/) @MaxLength(2000) text!: string;
  @IsOptional() @IsString() @Matches(/^[a-zA-Z0-9_-]{1,80}$/) voiceId?: string;
}

export class MusicDto {
  @IsString() @Matches(/\S/) @MaxLength(1000) prompt!: string;
  @IsNumber({ maxDecimalPlaces: 3 }) @Min(8) @Max(64) durationSec!: number;
}

export class PublishReelDto {
  @IsString() @Matches(/^[a-zA-Z0-9_-]{1,80}\.mp4$/i) filename!: string;
  @IsString() @Matches(/\S/) @MaxLength(2200) caption!: string;
}

function formSeconds({ value }: { value: unknown }) {
  return typeof value === 'string' && /^\d{1,3}(?:\.\d{1,3})?$/.test(value) ? Number(value) : value;
}

export class RemixVideoDto {
  @IsOptional() @IsString() @Matches(/^[a-zA-Z0-9_-]{1,80}\.mp4$/i) clipName?: string;
  @IsOptional() @IsString() @Matches(/^[a-zA-Z0-9_-]{1,80}\.srt$/i) srtName?: string;
  @IsOptional() @IsString() @Matches(/^[a-zA-Z0-9_-]{1,80}\.mp3$/i) musicName?: string;
  @IsOptional() @IsIn(['crop', 'blur']) layout?: 'crop' | 'blur';
  @IsOptional() @Transform(formSeconds) @IsNumber({ maxDecimalPlaces: 3 }) @Min(0) @Max(180) coldOpenStartSec?: number;
  @IsOptional() @Transform(formSeconds) @IsNumber({ maxDecimalPlaces: 3 }) @Min(2) @Max(4) coldOpenDurationSec?: number;
  @IsOptional() @IsString() @MaxLength(48) @Matches(/^[^\p{C}\p{Zl}\p{Zp}]+$/u) watermark?: string;
}
