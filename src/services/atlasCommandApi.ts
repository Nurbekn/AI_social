import { apiRequest } from './apiClient';

export const atlasCommandApi = {
  plan: (message: string, requestId: string, model: 'auto' | 'gpt' | 'gemini' = 'auto') =>
    apiRequest('/api/atlas/commands/plan', 'POST', 120000, { message, requestId, model }),
  confirm: (id: string) =>
    apiRequest(`/api/atlas/commands/${encodeURIComponent(id)}/confirm`, 'POST'),
  cancel: (id: string) =>
    apiRequest(`/api/atlas/commands/${encodeURIComponent(id)}/cancel`, 'POST'),
  office: () => apiRequest('/api/atlas/office'),
  inbox: () => apiRequest('/api/atlas/inbox'),
};
