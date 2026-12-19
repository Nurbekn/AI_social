import { IsIn, IsString, Matches, MaxLength, IsUUID } from 'class-validator';
import type { ModelPreference } from '../model-router/provider.types';

export class AtlasCommandDto {
  @IsString()
  @Matches(/^[a-zA-Z0-9_-]{1,100}$/)
  conversationId!: string;

  @IsString()
  @Matches(/^[a-zA-Z0-9_-]{1,100}$/)
  requestId!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(8000)
  message!: string;

  @IsIn(['auto', 'gpt', 'gemini'])
  model!: ModelPreference;
}

export class PromptProposalDto {
  @IsUUID()
  agentId!: string;

  @IsString()
  @Matches(/\S/)
  @MaxLength(2000)
  instruction!: string;
}
