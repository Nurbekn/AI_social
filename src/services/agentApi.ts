import { apiRequest } from './apiClient';

export interface BackendAgent {
  id: string;
  catalogKey: string | null;
  legacyKey: string | null;
  responsibilities: string[];
  name: string;
  description: string;
  department: string;
  systemPrompt: string;
  promptRevision: number;
  model: 'AUTO' | 'GPT' | 'GEMINI';
  modelId: string | null;
  status: 'ACTIVE' | 'INACTIVE';
  createdAt: string;
  updatedAt: string;
}

export interface CreateAgentInput {
  model: BackendAgent["model"];
  responsibilities?: string[];
  name: string;
  description: string;
  department: string;
  systemPrompt: string;
  modelId?: string | null;
}

const base = '/api/agents';

export const agentApi = {
  list: () => apiRequest<BackendAgent[]>(base),
  get: (id: string) => apiRequest<BackendAgent>(`${base}/${encodeURIComponent(id)}`),
  create: (input: CreateAgentInput) => apiRequest<BackendAgent>(base, 'POST', 30000, input),
  updateModel: (id: string, model: BackendAgent['model'], modelId: string | null) => apiRequest<BackendAgent>(`${base}/${encodeURIComponent(id)}/model`, 'PATCH', 30000, { model, modelId }),
  importLegacy: (input: CreateAgentInput & { legacyKey: string; history: Array<{ prompt: string; savedAt: string }> }) =>
    apiRequest<BackendAgent>(`${base}/legacy-import`, 'POST', 30000, input),
  history: (id: string) => apiRequest<Array<{ id: string; revision: number; prompt: string; archivedAt: string }>>(
    `${base}/${encodeURIComponent(id)}/prompt/history`,
  ),
  run: (agentId: string, task: string, preference?: import('../types/model').ModelPreference) =>
    apiRequest<{ status: string; output: string | null; error: string | null; result?: { summary: string; blockers: string[]; nextAction: string | null } }>(
      '/api/agent-runtime/run', 'POST', 200000, { agentId, task, preference, requestId: crypto.randomUUID() },
    ),
  updatePrompt: (id: string, systemPrompt: string, expectedRevision: number) =>
    apiRequest<BackendAgent>(`${base}/${encodeURIComponent(id)}/prompt`, 'PATCH', 30000, { systemPrompt, expectedRevision }),
};
