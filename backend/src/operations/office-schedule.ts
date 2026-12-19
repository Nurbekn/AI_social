import { localDay, localTime, ownerTimezone } from '../atlas-command/owner-intent';
import { officeKinds } from './office.dto';

export const scheduledKinds = ['publish-telegram', ...officeKinds];
export const recoverableKinds: string[] = [...officeKinds];

export function nextOccurrence(
  anchor: Date,
  scheduled: Date,
  clock: string,
  timezone: string,
  days: number,
) {
  if (days !== 1 && days !== 7) return;
  const originalDay = localDay(scheduled, 0, timezone);
  for (let offset = 0; offset <= 2 * days; offset++) {
    const day = localDay(anchor, offset, timezone);
    const difference = (Date.parse(day) - Date.parse(originalDay)) / 86400000;
    if (difference <= 0 || difference % days !== 0) continue;
    const candidate = localTime(day, clock, timezone);
    if (candidate && candidate > anchor) return candidate;
  }
}


// Setup schedules one reserve job per post, one daily discovery job and
// periodic evidence cycles. A zero budget remains an explicit pause.
export function setupWorkflowBudget(
  configured: number,
  postSlots: number,
  researchIntervalHours: number,
) {
  if (configured === 0) return 0;
  const interval = Math.max(3, researchIntervalHours || 6);
  const researchCycles = Math.ceil(24 / interval);
  if (postSlots === 0) return Math.max(configured, researchCycles);
  return Math.max(configured, postSlots + 1 + researchCycles);
}

export function nextReportTime(now: Date, weekly: boolean, timezone = ownerTimezone()) {
  const clock = weekly ? '09:00' : '18:00';
  for (let offset = 0; offset <= 7; offset++) {
    const day = localDay(now, offset, timezone);
    if (weekly && new Date(day + 'T00:00:00Z').getUTCDay() !== 1) continue;
    const runAt = localTime(day, clock, timezone);
    if (runAt && runAt > now) return { runAt, clock };
  }
}
