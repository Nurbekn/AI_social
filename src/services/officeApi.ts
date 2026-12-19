import { apiRequest } from './apiClient';

export interface OfficeSettings {
  mode: 'COPILOT' | 'AUTONOMOUS';
  paused: boolean;
  reserveTarget: number;
  freshnessDays: number;
  dailyPostLimit: number;
  channel: 'telegram' | 'instagram';
  language: 'en' | 'uz';
  dailyWorkflowBudget: number;
  revision: number;
  preferredFormats?: string[];
  priorityTopics?: string[];
  preferEvergreen?: boolean;
}

export interface OfficeAssignment {
  id: string;
  workflowId: string;
  description: string;
  deliverable: string;
  status: string;
  detail?: string;
  dependencies?: string[];
  runId?: string;
}

export interface OfficeRun {
  id: string;
  task: string;
  status: string;
  provider: string | null;
  model: string | null;
  createdAt: string;
  completedAt: string | null;
}

export interface OfficeActivity {
  id: string;
  catalogKey: string | null;
  name: string;
  status: 'ACTIVE' | 'INACTIVE';
  operation: string;
  activeRequests?: number;
  recentRuns?: OfficeRun[];
  assigned?: OfficeAssignment;
  open: OfficeAssignment[];
  finished: OfficeAssignment[];
  lastActivity: string | null;
  metrics: { completed: number; failed: number; deferred: number; durationMs: number | null } | null;
  revised: number;
}

export interface OfficeOverview {
  totalDrafts: number;
  generatedAt: string;
  agents: OfficeActivity[];
  providers: { provider: string; status: string; recentReservations: number; observableReserve: boolean }[];
  schedulerEnabled: boolean;
  emergencyStop: boolean;
  officePaused: boolean;
  timezone: string;
}

export interface ChannelScanResponse {
  brand: {
    id: string;
    name: string;
    audience: string;
    tone: string;
    language: string;
    keywords: string[];
    rules: string;
    revision: number;
  };
  channel: {
    username: string;
    title: string | null;
    bio: string | null;
    subscribers: number | null;
    postsAnalyzed: number;
  };
  dna: {
    niche: string;
    audience: string;
    primaryLanguage: 'uz' | 'en' | 'ru';
    toneOfVoice: string;
    writingStyleRules: string;
    visualStyle: string;
    contentPillars: string[];
    defaultHashtags: string[];
  };
  model: string;
}

export const officeApi = {
  overview: (signal?: AbortSignal) => apiRequest<OfficeOverview>('/api/atlas/office', 'GET', 30000, undefined, 'json', signal),
  brands: () => apiRequest<{ id: string; name: string; language: string; office: (OfficeSettings & { brandId: string }) | null }[]>('/api/office/brands'),
  configure: (brandId: string, settings: OfficeSettings) => apiRequest<OfficeSettings>(`/api/office/brands/${brandId}`, 'PATCH', 30000, settings),
  reserve: (brandId: string) => apiRequest<{ drafts: { id: string; topic: string }[]; opportunities: { id: string; topic: string }[] }>(`/api/office/brands/${brandId}/reserve`),
  scanChannel: (brandId: string, telegramUsername?: string) =>
    apiRequest<ChannelScanResponse>(`/api/office/brands/${brandId}/scan-channel`, 'POST', 90000, {
      ...(telegramUsername?.trim() ? { telegramUsername: telegramUsername.trim() } : {}),
    }),
  hold: (id: string, held: boolean, revision: number) => apiRequest<{ automaticHold: boolean; revision: number }>(`/api/office/drafts/${id}/hold`, 'PATCH', 30000, { held, revision }),
  cancelSchedule: (id: string) => apiRequest<{ status: string }>(`/api/operations/jobs/${id}/cancel`, 'POST'),
  approveBrand: (id: string) => apiRequest<{ id: string; name: string }>(`/api/office/onboarding/${id}/approve`, 'POST'),
};
