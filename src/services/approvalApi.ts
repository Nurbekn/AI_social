import { apiRequest } from './apiClient';
import type { AtlasApproval } from './atlasApi';

export const approvalApi = {
  createPromptChange: (input: { agentId: string; expectedRevision: number; proposedPrompt: string; reason: string }) =>
    apiRequest<{ id: string; status: string }>('/api/approvals/prompt-change', 'POST', 30000, { agentId: input.agentId, expectedRevision: input.expectedRevision, systemPrompt: input.proposedPrompt, reason: input.reason }),
  get: (id: string) => apiRequest<AtlasApproval>(`/api/approvals/${encodeURIComponent(id)}`),
  approve: (id: string) => apiRequest(`/api/approvals/${encodeURIComponent(id)}/approve`, 'POST'),
  reject: (id: string) => apiRequest(`/api/approvals/${encodeURIComponent(id)}/reject`, 'POST'),
};
