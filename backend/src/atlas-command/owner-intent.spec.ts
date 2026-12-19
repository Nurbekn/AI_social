import { localTime, parseOwnerIntent } from './owner-intent';

const now = new Date('2026-12-16T10:00:00Z');

describe('Atlas owner command parsing', () => {
  it('returns typed, deterministic low-risk and approval actions', () => {
    expect(parseOwnerIntent('Bugungi vazifalarni ko‘rsat.', now)).toEqual({
      action: 'today',
      uz: true,
    });
    expect(
      parseOwnerIntent('Assign Copywriter: Draft three hooks', now),
    ).toEqual({
      action: 'assign',
      uz: false,
      target: 'Copywriter',
      text: 'Draft three hooks',
    });
    expect(
      parseOwnerIntent('Activate prompt Atlas: Updated instructions', now)
        .action,
    ).toBe('stagePrompt');
    expect(parseOwnerIntent('Resume publishing', now).action).toBe('resume');
  });

  it('supports Uzbek multi-time preparation, recurrence and a publication blackout', () => {
    const preparation = parseOwnerIntent(
      'Ertaga soat 10:00, 14:00 va 18:00 da uchta post tayyorla.',
      now,
    );
    expect(preparation).toMatchObject({
      action: 'schedule',
      preparation: true,
      uz: true,
    });
    expect(preparation.times?.map((time) => time.toISOString())).toEqual([
      '2026-12-17T05:00:00.000Z',
      '2026-12-17T09:00:00.000Z',
      '2026-12-17T13:00:00.000Z',
    ]);
    expect(
      parseOwnerIntent('Har kuni ertalab trendlarni tekshir.', now),
    ).toMatchObject({ action: 'schedule', repeatDaily: true });
    expect(
      parseOwnerIntent('Ertaga avtomatik post chiqmasin.', now).action,
    ).toBe('skipTomorrow');
  });

  it('parses natural Uzbek clock and relative-minute post schedules', () => {
    const now = new Date('2026-12-18T05:18:00Z');
    const clock = parseOwnerIntent('keyingi postni 10 25 da quysin bugungi', now);
    expect(clock.action).toBe('schedule');
    expect(clock.times?.[0]?.toISOString()).toBe('2026-12-18T05:25:00.000Z');

    const rel = parseOwnerIntent('keyingi postni 7 minutdan keyimn quysin', now);
    expect(rel.action).toBe('schedule');
    expect(rel.times?.[0]?.toISOString()).toBe('2026-12-18T05:25:00.000Z');
  });

  it('asks about ambiguous or invalid requests and rejects unavailable actions', () => {
    for (const input of [
      'assign',
      'pause task x',
      'schedule research tomorrow',
      'schedule research on 2026-02-30 10:00',
    ])
      expect(parseOwnerIntent(input, now).action).toBe('clarify');
    expect(parseOwnerIntent('Publish this now', now).action).toBe(
      'unsupported',
    );
    expect(
      parseOwnerIntent('Please explain why we should stop publishing', now)
        .action,
    ).toBe('chat');
    expect(
      localTime('2026-03-08', '02:30', 'America/New_York'),
    ).toBeUndefined();
  });
});
