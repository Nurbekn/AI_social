import type { TaskKind } from './task-models';

export type ProviderName = 'gemini' | 'gpt';

export type ModelPreference = 'auto' | ProviderName;

export type FundingType = 'subscription' | 'free' | 'paid' | 'unknown';

export interface ModelMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ModelRequest {
  messages: ModelMessage[];
  preference: ModelPreference;
  modelId?: string;
  activityAgentId?: string;
  task?: TaskKind;
  allowModelFallback?: boolean;
  maxOutputTokens: number;
  jsonOutput?: boolean;
  responseJsonSchema?: object;
}

export type ProviderResult =
  | {
      status: 'success';
      text: string;
      model: string;
      inputTokens?: number;
      outputTokens?: number;
    }
  | { status: 'quota_exceeded'; resetAt?: number }
  | { status: 'local_budget_exhausted' }
  | { status: 'unavailable'; reason?: string };

export interface ModelProvider {
  name: ProviderName;
  isReady?(): Promise<boolean>;
  readQuota?(): Promise<
    Array<{ remainingPercent: number; requestPercent: number; resetAt: number }>
  >;
  generate(request: ModelRequest): Promise<ProviderResult>;
}

export interface ProviderRegistration {
  adapter: ModelProvider;
  enabled: boolean;
  funding: FundingType;
  fundingVerified: boolean;
  maxRequestsPerHour: number;
}

export const MODEL_PROVIDERS = Symbol('MODEL_PROVIDERS');
