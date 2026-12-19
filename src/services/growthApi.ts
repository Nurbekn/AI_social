import type {
  CommunityOverview,
  GrowthPeriod,
  GrowthPlatform,
  GrowthReport,
  GrowthSyncResult,
} from '../features/growth/growth.types';
import { apiRequest } from './apiClient';

const base = '/api/intelligence';
export function getGrowthReport(period: GrowthPeriod, filters: Record<string, string>, signal?: AbortSignal) {
  const params = new URLSearchParams({ period: String(period) });
  for (const [key, value] of Object.entries(filters)) if (value) params.set(key, value);
  return apiRequest<GrowthReport>(`${base}/growth/report?${params}`, 'GET', 30000, undefined, 'json', signal);
}

export const growthApi = {
  community: (brandId: string, signal?: AbortSignal) =>
    apiRequest<CommunityOverview>(`${base}/community/${brandId}`, 'GET', 30000, undefined, 'json', signal),
  sync: (body?: { platform?: GrowthPlatform | 'all'; brandId?: string }) =>
    apiRequest<GrowthSyncResult>('/api/growth/sync', 'POST', 60000, body ?? {}),
  write: (path: string, body?: unknown, method: 'POST' | 'PATCH' = 'POST') =>
    apiRequest<unknown>(base + path, method, 100000, body),
};
