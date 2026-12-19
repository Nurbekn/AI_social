import { apiRequest } from "./apiClient";

interface PublicationPolicy {
  emergencyStop: boolean;
  autoPublish: boolean;
  revision: number;
}

export type PublishPlatform = 'telegram' | 'instagram';

export interface PublicationRecord {
  id: string;
  draftId: string;
  draftRevision: number;
  platform: string;
  targetId: string;
  status: 'PENDING' | 'PUBLISHING' | 'PUBLISHED' | 'FAILED' | 'UNCERTAIN';
  externalId: string | null;
  attempts?: { id: string; reason: string | null; retryable: boolean }[];
}

export interface PublicationTarget {
  connected: boolean;
  publishingEnabled: boolean;
  canPublish?: boolean;
  channelId?: string;
  channel?: string;
  account?: { id: string; username: string; active: boolean };
}

export interface InboxPublication {
  id: string;
  draftId: string;
  platform: string;
  status: "PENDING" | "PUBLISHING" | "FAILED" | "UNCERTAIN";
  externalId: string | null;
  attempts: { reason: string | null; retryable: boolean }[];
}

export const publishingApi = {
  target: (platform: PublishPlatform) =>
    apiRequest<PublicationTarget>(`/api/publishing/${platform}/status`),
  history: (draftId: string) =>
    apiRequest<PublicationRecord[]>(`/api/publishing/drafts/${draftId}/history`),
  publish: (draftId: string, platform: PublishPlatform, expectedRevision: number, confirmedTarget: string) =>
    apiRequest<PublicationRecord>(`/api/publishing/${platform}/${draftId}`, 'POST', 180000, { expectedRevision, confirmedTarget }),
  retry: (id: string, attemptId: string) =>
    apiRequest<PublicationRecord>(`/api/publishing/history/${id}/retry`, 'POST', 180000, { attemptId }),
  setMedia: (id: string, expectedRevision: number, mode: 'studio' | 'text' | 'image', projectId?: string, taskId?: string) =>
    apiRequest(`/api/publishing/drafts/${id}/media`, 'PATCH', 30000, { expectedRevision, mode, projectId, taskId }),
  preflight: (id: string, platform: string) =>
    apiRequest<{ status: string; platform: string; kind: string; caption: string; itemCount: number }>(
      `/api/publishing/drafts/${id}/preflight?platform=${encodeURIComponent(platform)}`,
    ),
  policy: () => apiRequest<PublicationPolicy>("/api/publishing/policy"),
  setStop: (stopped: boolean, expectedRevision?: number) =>
    apiRequest<PublicationPolicy>("/api/publishing/emergency-stop", "PATCH", 30000, { stopped, expectedRevision }),
  inbox: () => apiRequest<{ publications: InboxPublication[] }>("/api/atlas/inbox"),
};
