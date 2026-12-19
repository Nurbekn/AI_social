import { useEffect, useState } from 'react';
import { apiRequest } from '../../services/apiClient';

export type ChannelTargets = Record<
  'telegram' | 'instagram',
  { targetId: string | null; tokenConfigured: boolean }
>;

export type TelegramLiveStatus = {
  connected: boolean;
  bot: string;
  channelId: string;
  channel: string;
  channelUsername: string | null;
  publishingEnabled: boolean;
  channelRole: string;
  linkedDiscussion: string | null;
  canPublish: boolean;
};

export type TelegramCommunityState = {
  config: {
    enabled: boolean;
    privateDM: boolean;
    secretaryMode?: boolean;
    businessConnectionId?: string | null;
    businessCanReply?: boolean;
    brandId: string | null;
  };
  lastPollAt: string | null;
  lastError: string | null;
};

export type InstagramCommunityState = {
  config: {
    enabled: boolean;
    accountId?: string | null;
    brandId: string | null;
  };
  lastCheck?: string | null;
  lastError?: string | null;
};

export type PublishingDiagnostics = {
  checkedAt: string;
  sameDayCatchUp?: boolean;
  minPublishSpacingMinutes?: number;
  blockers: string[];
  env: Record<string, boolean>;
  policy: {
    setupCompleted: boolean;
    officePaused: boolean;
    emergencyStop: boolean;
    mode: string;
    autoPublish: boolean;
    dailyPostLimit: number;
  } | null;
  nextSlots: Array<{
    platform: string;
    clock: string;
    scheduledAt: string;
    targetId: string;
    status: string;
  }>;
  readyDrafts: {
    telegram: { eligible: number; totalUnpublished: number };
    instagram: { eligible: number; totalUnpublished: number };
  };
};

export type ChannelSetup = {
  targets: ChannelTargets | null;
  policy: {
    mode: 'COPILOT' | 'AUTONOMOUS';
    autoPublish: boolean;
    emergencyStop: boolean;
    dailyPostLimit?: number;
  } | null;
  brands: { id: string; name: string }[];
  telegramStatus: TelegramLiveStatus | null;
  telegramCommunity: TelegramCommunityState | null;
  instagramCommunity: InstagramCommunityState | null;
  diagnostics: PublishingDiagnostics | null;
};

function fulfilled<T>(result: PromiseSettledResult<T>): T | null {
  return result.status === 'fulfilled' ? result.value : null;
}

export function useChannelSetup() {
  const [setup, setSetup] = useState<ChannelSetup>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    const signal = controller.signal;

    async function load() {
      setLoading(true);
      setError('');
      try {
        const results = await Promise.allSettled([
          apiRequest<ChannelTargets>('/api/publishing/targets', 'GET', 15000, undefined, 'json', signal),
          apiRequest<NonNullable<ChannelSetup['policy']>>('/api/publishing/policy', 'GET', 15000, undefined, 'json', signal),
          apiRequest<{ id: string; name: string }[]>('/api/editorial/brands', 'GET', 15000, undefined, 'json', signal),
          apiRequest<TelegramLiveStatus>('/api/publishing/telegram/status', 'GET', 15000, undefined, 'json', signal),
          apiRequest<TelegramCommunityState>('/api/community/telegram', 'GET', 15000, undefined, 'json', signal),
          apiRequest<InstagramCommunityState>('/api/community/instagram', 'GET', 15000, undefined, 'json', signal),
          apiRequest<PublishingDiagnostics>('/api/publishing/diagnostics', 'GET', 15000, undefined, 'json', signal),
        ]);
        if (signal.aborted) return;

        const targets = fulfilled(results[0]);
        const policy = fulfilled(results[1]);
        const brands = fulfilled(results[2]) ?? [];
        const telegramStatus = fulfilled(results[3]);
        const telegramCommunity = fulfilled(results[4]);
        const instagramCommunity = fulfilled(results[5]);
        const diagnostics = fulfilled(results[6]);

        if (!targets && !policy && !diagnostics) {
          setSetup(undefined);
          setError('Workspace ma’lumotlari yuklanmadi.');
        } else {
          setSetup({
            targets,
            policy,
            brands,
            telegramStatus,
            telegramCommunity,
            instagramCommunity,
            diagnostics,
          });
        }
      } catch {
        if (!signal.aborted) {
          setSetup(undefined);
          setError('Workspace ma’lumotlari yuklanmadi.');
        }
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }

    void load();
    return () => controller.abort();
  }, [revision]);

  return { setup, loading, error, refresh: () => setRevision((value) => value + 1) };
}
