import {
  buildTechTunezStyleSuffix,
  detectStyleId,
  normalizeBrandCasing,
  pickTechTunezStyle,
  resetVisualStyleHistory,
  TECHTUNEZ_VISUAL_STYLES,
} from './visual-styles';

describe('TechTunez rotating visual styles', () => {
  beforeEach(() => resetVisualStyleHistory());

  it('defines 6 distinct curated editorial tech styles', () => {
    expect(TECHTUNEZ_VISUAL_STYLES).toHaveLength(6);
    const ids = new Set(TECHTUNEZ_VISUAL_STYLES.map((s) => s.id));
    expect(ids.size).toBe(6);
  });

  it('never picks the same style back-to-back for the same brand/platform key', () => {
    let previousId = '';
    for (let i = 0; i < 18; i += 1) {
      const style = pickTechTunezStyle({
        key: 'techtunez:telegram',
        seed: i % 3 === 0 ? 'identical-topic-seed' : `topic-${i}`,
      });
      expect(style.id).not.toBe(previousId);
      previousId = style.id;
    }
  });

  it('respects explicit excludeId from persisted DB prompts and detects style labels', () => {
    const first = pickTechTunezStyle({ key: 'techtunez:instagram', seed: 'ai-chip' });
    const suffix = buildTechTunezStyleSuffix(first);
    expect(detectStyleId(suffix)).toBe(first.id);
    expect(suffix).toContain('Frame closer');
    expect(suffix).toContain('never default to a generic developer sitting at two monitors');
    expect(suffix).toContain('NO misspelled or garbled AI text');

    resetVisualStyleHistory();
    const second = pickTechTunezStyle({
      key: 'techtunez:instagram',
      excludeId: first.id,
      seed: 'ai-chip',
    });
    expect(second.id).not.toBe(first.id);
  });

  it('normalizes brand casing strictly to TechTunez', () => {
    expect(normalizeBrandCasing('Techtunez')).toBe('TechTunez');
    expect(normalizeBrandCasing('TECHTUNEZ news')).toBe('TechTunez news');
  });
});
