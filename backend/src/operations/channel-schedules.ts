import type { AutomationPolicy } from '../generated/prisma/client';
import type { IntegrationPlatform } from '../publishing/integration-targets';

export const schedulePlatforms = ['telegram', 'instagram'] as const;
export const scheduleClock = /^([01]\d|2[0-3]):[0-5]\d$/;

export type ChannelSchedule = {
  platform: IntegrationPlatform;
  times: string[];
  targetId: string;
};

export function channelSchedules(policy: AutomationPolicy, legacyPlatform?: string | null): ChannelSchedule[] {
  const stored = policy.setupChannelSchedules;
  if (Array.isArray(stored)) {
    return stored.flatMap((item) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) return [];
      const { platform, times, targetId } = item;
      if (
        (platform !== 'telegram' && platform !== 'instagram') ||
        !policy.setupChannels.includes(platform) || typeof targetId !== 'string' ||
        !targetId || !Array.isArray(times) ||
        !times.every((time): time is string => typeof time === 'string' && scheduleClock.test(time))
      ) return [];
      const filteredTimes =
        platform === 'instagram' ? times.filter((t) => t !== '09:00') : times;
      if (!filteredTimes.length) return [];
      return [{ platform, times: filteredTimes, targetId }];
    });
  }
  if (
    (legacyPlatform === 'telegram' || legacyPlatform === 'instagram') &&
    policy.setupChannels.includes(legacyPlatform) && policy.setupPrimaryTargetId
  ) return [{ platform: legacyPlatform, times: policy.setupPublishTimes, targetId: policy.setupPrimaryTargetId }];
  return [];
}

export function setupSlotCount(policy: AutomationPolicy) {
  return Array.isArray(policy.setupChannelSchedules)
    ? channelSchedules(policy).reduce((count, schedule) => count + schedule.times.length, 0)
    : policy.setupPublishTimes.length;
}

export function setupReserveTask(platform: IntegrationPlatform, time: string) {
  return `setup-reserve:${platform}:${time}`;
}

export function parseSetupReserveTask(task: string | null) {
  for (const platform of schedulePlatforms) {
    const prefix = `setup-reserve:${platform}:`;
    if (task?.startsWith(prefix)) {
      const time = task.slice(prefix.length);
      if (scheduleClock.test(time)) return { platform, time };
    }
  }
}

export function preparationClock(clock: string, minutes: number) {
  const [hour, minute] = clock.split(':').map(Number);
  const value = (hour * 60 + minute - minutes + 1440) % 1440;
  return String(Math.floor(value / 60)).padStart(2, '0') + ':' + String(value % 60).padStart(2, '0');
}
