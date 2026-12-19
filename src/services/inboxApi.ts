import type { InboxItem, InboxStatus } from '../features/inbox/inbox.types';
import { apiRequest } from './apiClient';

export function getInbox(includeArchived: boolean, signal?: AbortSignal) {
  return apiRequest<InboxItem[]>(`/api/office/inbox?archived=${includeArchived}`, 'GET', 30000, undefined, 'json', signal);
}

export function getInboxItem(id: string) {
  return apiRequest<InboxItem & { evidence?: unknown }>(`/api/office/inbox/${id}`);
}

export function updateInbox(id: string, status: InboxStatus, snoozedUntil?: string) {
  return apiRequest<InboxItem>(`/api/office/inbox/${id}`, 'PATCH', 30000, { status, snoozedUntil });
}

export function bulkUpdateInbox(ids: string[], status: 'read' | 'resolved' | 'archived') {
  return apiRequest<{ updated: number }>('/api/office/inbox/bulk', 'POST', 30000, { ids, status });
}
