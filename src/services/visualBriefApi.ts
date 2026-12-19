import { apiRequest } from './apiClient';

export const visualFields = {
  concept: 'Vizual g‘oya',
  objective: 'Maqsad',
  composition: 'Kompozitsiya',
  hierarchy: 'Vizual ustuvorlik',
  typography: 'Matn uslubi',
  branding: 'Brend joylashuvi',
  watermark: 'Belgi joylashuvi',
  altText: 'Rasm tavsifi',
  readability: 'O‘qish qulayligi',
  imagePrompt: 'Rasm yaratish prompti',
};

export type VisualBrief = Record<keyof typeof visualFields, string> & {
  aspectRatio: string;
  palette: string[];
  mediaSourceIds: string[];
};

interface VisualRevision {
  revision: number;
  draftRevision: number;
  agentPromptRevision: number;
  brief: VisualBrief;
  sources: { id: string; url: string; title: string; mediaUrls: string[] }[];
}

export interface CreativeState {
  draftId: string;
  brief: VisualRevision | null;
  history: VisualRevision[];
  briefStatus: 'NOT_CREATED' | 'READY' | 'STALE';
  workflowId: string | null;
  workflowStatus: string | null;
  detail: string | null;
  blockers: string[];
}

const pathFor = (id: string) => `/api/orchestration/drafts/${encodeURIComponent(id)}/creative`;
export const visualBriefApi = {
  inspect: (id: string, signal?: AbortSignal) => apiRequest<CreativeState>(pathFor(id), 'GET', 15000, undefined, 'json', signal),
  generate: (id: string, mode: 'brief' | 'prompt', requestId: string) =>
    apiRequest<{ workflowId: string }>(pathFor(id), 'POST', 30000, { requestId, mode }),
  update: (id: string, expectedRevision: number, brief: VisualBrief) =>
    apiRequest(pathFor(id), 'PATCH', 30000, { expectedRevision, brief }),
};
