import { ServiceUnavailableException } from '@nestjs/common';

export const MIN_PUBLISH_SPACING_MS = 20 * 60_000;

export const CRITICAL_RISK_SQL_REGEX =
  '(high[- ]?risk|critical|urgent|severe|blocker|legal|copyright|trademark|defamation|privacy|security|misinformation|yuqori xavf|jiddiy|shoshilinch)';

const CRITICAL_RISK_PATTERN = new RegExp(CRITICAL_RISK_SQL_REGEX, 'i');

const TRANSIENT_NETWORK_PATTERN =
  /EAI_AGAIN|ENOTFOUND|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EHOSTUNREACH|ENETUNREACH|fetch failed|network|timeout|abort/i;

const PERMANENT_CONFIG_PATTERN =
  /not configured|invalid member count|must be a verified/i;

export function hasCriticalRisk(risks?: readonly string[] | null): boolean {
  return Boolean(risks?.some((risk) => CRITICAL_RISK_PATTERN.test(risk)));
}

export function isTransientNetworkError(error: unknown): boolean {
  const parts: string[] = [];
  if (error instanceof Error) {
    if (error.message) parts.push(error.message);
    const withCode = error as Error & {
      code?: unknown;
      cause?: { code?: unknown; message?: unknown };
    };
    if (typeof withCode.code === 'string') parts.push(withCode.code);
    if (typeof withCode.cause?.code === 'string') parts.push(withCode.cause.code);
    if (typeof withCode.cause?.message === 'string')
      parts.push(withCode.cause.message);
  } else if (typeof error === 'string') {
    parts.push(error);
  }
  const combined = parts.join(' ');
  if (PERMANENT_CONFIG_PATTERN.test(combined)) return false;
  if (error instanceof ServiceUnavailableException) return true;
  return TRANSIENT_NETWORK_PATTERN.test(combined);
}
