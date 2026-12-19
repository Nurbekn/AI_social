import { apiRequest } from './apiClient';

export interface GptStatus {
  status: string;
  sharing: boolean;
  profileId: string | null;
  profileLabel: string | null;
  name: string | null;
  email: string | null;
  usageConfirmed: boolean;
}

export interface GptProfile {
  id: string;
  label: string;
  status: string;
  sharing: boolean;
  email: string | null;
}

export interface GptModel { slug: string; displayName: string; }

const base = '/api/providers/gpt';

export const providerApi = {
  status: () => apiRequest<GptStatus>(`${base}/status`),
  profiles: () => apiRequest<GptProfile[]>(`${base}/profiles`),
  models: () => apiRequest<GptModel[]>(`${base}/models`),
  connect: () => apiRequest<GptStatus>(`${base}/connect`, 'POST', 330000),
  addAccount: () => apiRequest<GptStatus>(`${base}/accounts/add`, 'POST', 330000),
  select: (id: string) => apiRequest<GptStatus>(`${base}/profiles/${encodeURIComponent(id)}/select`, 'POST'),
  disconnect: () => apiRequest<GptStatus>(`${base}/disconnect`, 'POST'),
  confirmUsage: () => apiRequest<GptStatus>(`${base}/usage/confirm`, 'POST'),
};
