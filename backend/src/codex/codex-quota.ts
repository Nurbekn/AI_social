import { quotaConfig } from '../model-router/quota.config';

export interface CodexQuotaWindow {
  usedPercent: number;
  windowDurationMins: number;
  resetsAt: number;
}

export function asRecord(value: unknown) {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

function parseWindow(value: unknown): CodexQuotaWindow | null {
  const data = asRecord(value);

  if (
    !data ||
    typeof data.usedPercent !== 'number' ||
    !Number.isFinite(data.usedPercent) ||
    data.usedPercent < 0 ||
    data.usedPercent > 100 ||
    typeof data.windowDurationMins !== 'number' ||
    !Number.isFinite(data.windowDurationMins) ||
    data.windowDurationMins <= 0 ||
    typeof data.resetsAt !== 'number' ||
    !Number.isFinite(data.resetsAt)
  ) {
    return null;
  }

  return {
    usedPercent: data.usedPercent,
    windowDurationMins: data.windowDurationMins,
    resetsAt: data.resetsAt,
  };
}

export function evaluateCodexQuota(accountType: unknown, response: unknown) {
  const data = asRecord(response);
  const limits = asRecord(data?.rateLimits);
  const credits = asRecord(limits?.credits);
  const byId = asRecord(data?.rateLimitsByLimitId);

  const primary = parseWindow(limits?.primary);
  const secondary = parseWindow(limits?.secondary);

  const windows = [primary, secondary].filter(
    (window): window is CodexQuotaWindow => window !== null,
  );

  const safetyBuffer = 5;

  const startThreshold = quotaConfig.automationBudgetPercent - safetyBuffer;

  const result = {
    windows,
    startThreshold,
    ownerReservePercent: quotaConfig.ownerReservePercent,
  };

  if (accountType !== 'chatgpt') {
    return {
      ...result,
      allowed: false,
      reason: 'SUBSCRIPTION_REQUIRED',
    };
  }

  if (
    !primary ||
    !secondary ||
    !byId ||
    limits?.limitId !== 'codex' ||
    Object.keys(byId).some((key) => key !== 'codex')
  ) {
    return {
      ...result,
      allowed: false,
      reason: 'QUOTA_UNKNOWN',
    };
  }

  if (
    credits?.hasCredits !== false ||
    credits?.unlimited !== false ||
    credits?.balance !== '0'
  ) {
    return {
      ...result,
      allowed: false,
      reason: 'PAID_USAGE_NOT_EXCLUDED',
    };
  }

  if (
    data?.ordinaryUsageAllowed !== true ||
    limits?.spendControlReached !== false ||
    limits?.rateLimitReachedType !== null ||
    limits?.individualLimit !== null
  ) {
    return {
      ...result,
      allowed: false,
      reason: 'PROVIDER_RESTRICTED',
    };
  }

  if (windows.some((window) => window.usedPercent >= startThreshold)) {
    return {
      ...result,
      allowed: false,
      reason: 'OWNER_RESERVE_PROTECTED',
    };
  }

  return {
    ...result,
    allowed: true,
    reason: 'QUOTA_AVAILABLE',
  };
}
