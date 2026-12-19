jest.mock('../database/database.service', () => ({ DatabaseService: class {} }));
jest.mock('../studio/studio.service', () => ({ StudioService: class {} }));
jest.mock('../studio/local-media', () => ({ probe: jest.fn() }));
jest.mock('sharp', () => jest.fn());

import { extractBrandDna, resolveBrandWatermark } from './brand-dna';
import { fitTelegramMediaCaption } from '../publishing/publication-media.service';
import { reelCoverOverlay } from '../video/finish';

describe('Universal Multi-Niche Brand DNA & Dynamic Handles', () => {
  it('produces football channel @futbol_uz watermark, cover overlay, and Telegram footer with zero TechTunez strings', () => {
    const dna = extractBrandDna({
      id: 'brand-futbol',
      name: 'Futbol UZ',
      audience: 'O‘zbekiston futbol muxlislari',
      tone: 'jonli, tahliliy, hissiyotli',
      language: 'uz',
      keywords: ['Chempionlar ligasi', 'Taktika', 'Transferlar'],
      rules: 'Qisqa paragraflar, o‘yin statistikasi bilan.',
      researchPriorities: {
        niche: 'Football & Sports Analytics',
        visualStyle: 'Dramatic stadium floodlights, pitch-level action photography, high contrast',
        defaultHashtags: ['#futbol', '#futboluz', '#chempionlarligasi', '#sport', '#reelsuz'],
        telegramHandle: '@futbol_uz',
      },
    });

    expect(dna.name).toBe('Futbol UZ');
    expect(dna.niche).toBe('Football & Sports Analytics');
    expect(dna.defaultHashtags).toContain('#futbol');
    expect(JSON.stringify(dna)).not.toMatch(/techtunez|tech_tunez/i);

    const watermark = resolveBrandWatermark(dna);
    expect(watermark).toBe('@futbol_uz');

    const caption = fitTelegramMediaCaption('Bugun kechqurun katta final!', [], 1024, watermark);
    expect(caption).toContain('📲 @futbol_uz');
    expect(caption).not.toMatch(/techtunez|tech_tunez/i);

    const noHandleCaption = fitTelegramMediaCaption('Kanalsiz test post.', [], 1024, null);
    expect(noHandleCaption).toBe('Kanalsiz test post.');
    expect(noHandleCaption).not.toContain('📲');

    const coverSvg = reelCoverOverlay('Yevropa finali tahlili', watermark, dna.name).toString('utf8');
    expect(coverSvg).toContain('@futbol_uz');
    expect(coverSvg).not.toMatch(/techtunez|tech_tunez/i);
  });
});
