import { isISO8601 } from 'class-validator';

export const ACTIONS = [
  'chat',
  'list_agents',
  'list_drafts',
  'list_jobs',
  'list_brands',
  'publication_history',
  'check_inbox',
  'schedule_research',
  'unsupported',
] as const;
export type AtlasAction = (typeof ACTIONS)[number];
export interface AtlasDecision {
  action: AtlasAction;
  reply: string;
  runAt: string | null;
}

export function parseDecision(output: string): AtlasDecision {
  if (output.length > 4000) throw new Error('Decision too large');
  const data: unknown = JSON.parse(output.trim());
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new Error('Invalid Atlas decision');
  const value = data as Record<string, unknown>;
  if (
    Object.keys(value).sort().join(',') !== 'action,reply,runAt' ||
    typeof value.action !== 'string' ||
    !ACTIONS.includes(value.action as AtlasAction) ||
    typeof value.reply !== 'string' ||
    value.reply.length > 1500
  ) {
    throw new Error('Invalid Atlas decision');
  }
  if (value.action === 'schedule_research') {
    if (
      typeof value.runAt !== 'string' ||
      !isISO8601(value.runAt, { strict: true }) ||
      !/(Z|[+-]\d{2}:\d{2})$/.test(value.runAt)
    )
      throw new Error('Invalid schedule time');
    const time = Date.parse(value.runAt);
    const now = Date.now();
    if (!Number.isFinite(time) || time <= now || time > now + 30 * 86400000) {
      throw new Error('Schedule time out of range');
    }
    value.runAt = new Date(time).toISOString();
  } else if (value.runAt !== null) throw new Error('Unexpected schedule time');
  return value as unknown as AtlasDecision;
}
