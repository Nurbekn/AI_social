import type { PublishPlatform } from './publishingApi';
import { apiRequest } from './apiClient';

export type SelectedMedia = 'text' | 'source-image' | 'image' | 'ai-image' | 'carousel' | 'video';

export interface ContentDraft {
  id: string;
  topic: string;
  brand: string;
  text: string;
  format: string;
  activeImageId?: string | null;
  revision: number;
  automaticHold: boolean;
  publishingProjectId?: string | null;
  publishingTaskId?: string | null;
  publishingTextOnly?: boolean;
  recommendedMedia?: SelectedMedia | null;
  platform?: string | null;
  language?: string | null;
  sourceUrls?: string[];
  createdAt: string;
  updatedAt: string;
}

const base = '/api/content/drafts';

export const contentApi = {
  get: (id: string) => apiRequest<ContentDraft>(`${base}/${encodeURIComponent(id)}`),
  list: () => apiRequest<ContentDraft[]>(base),
  image: (id: string) => apiRequest<Blob>(`${base}/${encodeURIComponent(id)}/image`, 'GET', 30000, undefined, 'blob'),
  update: (id: string, text: string, expectedRevision: number) => apiRequest<ContentDraft>(`${base}/${encodeURIComponent(id)}`, 'PATCH', 30000, { text, expectedRevision }),
  hold: (id: string, held: boolean, revision: number) =>
    apiRequest<{ id: string; automaticHold: boolean; revision: number }>(`/api/office/drafts/${id}/hold`, 'PATCH', 30000, { held, revision }),
  generate: (input: ProductionInput & { requestId: string }) =>
    apiRequest<{ workflowId: string }>('/api/orchestration/content-workflows', 'POST', 30000, input),
  workflow: (id: string, signal: AbortSignal) =>
    apiRequest<ProductionWorkflow>(`/api/atlas/workflows/${encodeURIComponent(id)}`, 'GET', 15000, undefined, 'json', signal),
  retry: (id: string) => apiRequest(`/api/atlas/workflow-tasks/${encodeURIComponent(id)}/retry`, 'POST'),
};

export interface ProductionInput {
  brandId: string;
  channel: PublishPlatform;
  language: 'uz' | 'en';
  media: 'auto' | SelectedMedia;
  topic: string;
}

export interface ProductionWorkflow {
  id: string;
  tasks: { id: string; agentId: string; key: string; status: string; detail: string | null; blockers?: string[]; recommendedAction?: string | null; attempts: number; runAt: string }[];
  agents: { id: string; name: string }[];
  blockers: string[];
  limits: { attempts: number };
  draft: { id: string; revision: number; recommendedMedia?: SelectedMedia | null } | null;
  intelligence: { media?: ProductionInput['media'] };
}
