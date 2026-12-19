import { apiRequest } from './apiClient';

export async function getSystemStatus(signal?: AbortSignal) {
  const [policy, capabilities] = await Promise.all([
    apiRequest<{ mode: 'COPILOT' | 'AUTONOMOUS'; emergencyStop: boolean; officePaused: boolean; autoPublish: boolean }>(
      '/api/publishing/policy', 'GET', 15000, undefined, 'json', signal,
    ),
    apiRequest<{ schedulerEnabled: boolean; telegramEnabled: boolean; instagramEnabled: boolean; autonomousEnabled: boolean }>(
      '/api/publishing/capabilities', 'GET', 15000, undefined, 'json', signal,
    ),
  ]);
  return { ...policy, ...capabilities };
}

export function setOfficePause(paused: boolean) {
  return apiRequest<{ officePaused: boolean }>('/api/office/pause', 'PATCH', 15000, { paused });
}
