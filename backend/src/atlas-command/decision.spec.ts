import { parseDecision } from './decision';

describe('Atlas decisions', () => {
  it('accepts allowlisted read actions', () => {
    expect(
      parseDecision('{"action":"list_agents","reply":"Agents","runAt":null}'),
    ).toEqual({ action: 'list_agents', reply: 'Agents', runAt: null });
  });

  it('normalizes scheduled times and rejects extra capabilities', () => {
    const tomorrow = new Date(Date.now() + 86400000).toISOString();
    expect(
      parseDecision(
        JSON.stringify({
          action: 'schedule_research',
          reply: 'Plan',
          runAt: tomorrow,
        }),
      ).runAt,
    ).toBe(tomorrow);
    expect(() =>
      parseDecision('{"action":"publish","reply":"Done","runAt":null}'),
    ).toThrow();
    expect(() =>
      parseDecision(
        '{"action":"chat","reply":"Hi","runAt":"2030-01-01T00:00:00Z"}',
      ),
    ).toThrow();
  });
});
