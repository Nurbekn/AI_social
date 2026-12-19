import type { BrandDNA, Platform, PlatformConfiguration } from '../features/platforms/platform.types';
import { apiRequest } from './apiClient';

export async function getPlatformConfiguration(platform: Platform, signal?: AbortSignal): Promise<PlatformConfiguration> {
  const [policy, brands, status] = await Promise.all([
    apiRequest<{ mode: 'COPILOT' | 'AUTONOMOUS' }>('/api/publishing/policy', 'GET', 15000, undefined, 'json', signal),
    apiRequest<BrandDNA[]>('/api/editorial/brands', 'GET', 15000, undefined, 'json', signal),
    apiRequest<{
      connected: boolean; channel?: string; bot?: string; canPublish?: boolean;
      linkedDiscussion?: string | null; channelRole?: string;
      account?: { username: string }; publishingEnabled?: boolean;
    }>(`/api/publishing/${platform}/status`, 'GET', 15000, undefined, 'json', signal).catch(() => null),
  ]);
  return {
    platform,
    accountName: status?.channel ?? status?.account?.username ?? null,
    username: status?.bot ?? status?.account?.username ?? null,
    connection: status?.connected ? 'connected' : status ? 'disconnected' : 'error',
    mode: policy.mode === 'AUTONOMOUS' ? 'autonomous' : 'copilot',
    brand: brands.length === 1 ? brands[0] : null,
    lastCheckedAt: status ? new Date().toISOString() : null,
    canPublish: status?.canPublish ?? (platform === 'instagram' && status?.connected === true),
    publishingEnabled: status?.publishingEnabled === true,
    linkedDiscussion: status?.linkedDiscussion ?? null,
    channelRole: status?.channelRole ?? null,
  };
}
