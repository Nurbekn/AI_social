import { memoryTerms, memoryScore } from './memory-ranking';

describe('Memory ranking', () => {
  const note = {
    kind: 'knowledge',
    content: 'Telegram postlari va dasturlash',
    agentId: 'agent-1',
    brandId: 'brand-1',
    updatedAt: new Date(),
  };

  it('finds relevant memory', () => {
    expect(memoryScore(
      'Telegram dasturlash',
      note,
      'agent-1',
      'brand-1',
    )).toBeGreaterThan(0);
  });

  it('ignores unrelated memory', () => {
    expect(memoryScore(
      'Futbol musobaqasi',
      note,
      'agent-1',
      'brand-1',
    )).toBe(0);
  });

  it('normalizes Uzbek apostrophes', () => {
    expect(memoryTerms('O‘zbekiston'))
      .toEqual(memoryTerms("O'zbekiston"));
  });
});
