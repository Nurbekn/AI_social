import { apiRequest } from './apiClient';

export type SetupPlatform = 'telegram' | 'instagram';
export type ChannelTimes = { platform: SetupPlatform; times: string[] };
export type SetupBrand = {
  id: string; revision: number; name: string; audience: string; tone: string;
  language: string; keywords: string[]; rules: string;
};
export type SetupStatus = {
  completed: boolean; paused: boolean; revision: number; brands: SetupBrand[];
  researchIntervalHours: number; publishTimes: string[];
  channels: SetupPlatform[]; schedules: ChannelTimes[]; timezone: string; autoRender: boolean; dailyPostLimit: number;
};
export type SetupPayload = {
  brandId?: string; expectedBrandRevision?: number; expectedPolicyRevision?: number;
  name: string; audience: string; tone: string; language: string;
  keywords: string[]; rules: string; channels: SetupPlatform[];
  primaryChannel: SetupPlatform; publishTimes: string[]; schedules: ChannelTimes[];
  researchIntervalHours: number; mode: 'COPILOT' | 'AUTONOMOUS';
  resumeExisting: boolean;
  allowTextOnly: boolean; ownerAlerts: boolean; autoRender: boolean;
};
export type SetupValidation = {
  ready: boolean; revision: number;
  checks: { name: string; ok: boolean; detail: string }[];
};

export const setupApi = {
  status: () => apiRequest<SetupStatus>('/api/setup'),
  schedules: (schedules: ChannelTimes[], expectedRevision: number) =>
    apiRequest<SetupStatus>('/api/setup/schedules', 'PATCH', 15000, { schedules, expectedRevision }),
  check: (data: SetupPayload) => apiRequest<SetupValidation>('/api/setup/check', 'POST', 180000, data),
  start: (data: SetupPayload) => apiRequest<{ completed: true; brandId: string } | { completed: false; validation: SetupValidation }>('/api/setup/start', 'POST', 180000, data),
};
