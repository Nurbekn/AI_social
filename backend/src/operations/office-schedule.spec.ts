import { localTime, parseOwnerIntent } from '../atlas-command/owner-intent';
import { nextOccurrence, nextReportTime, setupWorkflowBudget } from './office-schedule';

describe('Office schedules', () => {
  it('plans daily briefings and Monday reviews in the owner timezone', () => {
    const now = new Date('2026-12-18T13:30:00Z');
    expect(nextReportTime(now, false, 'Asia/Tashkent')?.runAt.toISOString())
      .toBe('2026-12-19T13:00:00.000Z');
    expect(nextReportTime(now, true, 'Asia/Tashkent')?.runAt.toISOString())
      .toBe('2026-12-21T04:00:00.000Z');
  });

  it('budgets three or four posts alongside the full research schedule', () => {
    expect(setupWorkflowBudget(3, 3, 6)).toBe(8);
    expect(setupWorkflowBudget(3, 4, 3)).toBe(13);
  });

  it('preserves an explicit pause and larger owner budgets', () => {
    expect(setupWorkflowBudget(0, 4, 3)).toBe(0);
    expect(setupWorkflowBudget(18, 4, 3)).toBe(18);
  });

  it('keeps periodic research capacity when postSlots is zero and office is not paused', () => {
    expect(setupWorkflowBudget(1, 0, 6)).toBe(4);
    expect(setupWorkflowBudget(0, 0, 6)).toBe(0);
  });

  it('coalesces missed days and preserves the local clock across daylight saving', () => {
    const timezone = 'America/New_York';
    const scheduled = localTime('2026-03-06', '09:00', timezone)!;
    const anchor = new Date('2026-03-09T15:00:00Z');
    expect(
      nextOccurrence(anchor, scheduled, '09:00', timezone, 1)?.toISOString(),
    ).toBe('2026-03-10T13:00:00.000Z');
    expect(
      nextOccurrence(anchor, scheduled, '09:00', timezone, 7)?.toISOString(),
    ).toBe('2026-03-13T13:00:00.000Z');
  });

  it('rejects ambiguous local times and parses office requests without inference', () => {
    expect(
      localTime('2026-11-01', '01:30', 'America/New_York'),
    ).toBeUndefined();
    expect(
      localTime('2026-03-08', '02:30', 'America/New_York'),
    ).toBeUndefined();
    const now = new Date('2026-03-09T05:00:00Z');
    expect(
      parseOwnerIntent('Ertaga uchta post tayyorla.', now).times,
    ).toHaveLength(3);
    expect(
      parseOwnerIntent('Menga har kuni ertalab qisqa hisobot ber.', now),
    ).toMatchObject({
      action: 'officeSchedule',
      officeKind: 'briefing',
      repeatDays: 1,
      uz: true,
    });
  });
});
