jest.mock('../database/database.service', () => ({ DatabaseService: class {} }));
jest.mock('../model-router/model-router.service', () => ({ ModelRouterService: class {} }));

import { parseTelegramPublicChannelProfile } from '../intelligence/telegram-public-metrics';
import { ChannelDnaService } from './channel-dna.service';

describe('ChannelDnaService & Telegram public channel profile parser', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('parses channel metadata and posts from t.me/s HTML', () => {
    const html = `
      <div class="tgme_channel_info_header_title"><span>Futbol UZ</span></div>
      <div class="tgme_channel_info_description">O‘zbekiston va jahon futboli yangiliklari</div>
      <div class="tgme_channel_info_counter">
        <span class="counter_value">42.5K</span>
        <span class="counter_type">subscribers</span>
      </div>
      <div class="tgme_widget_message_text">Bugun Chempionlar ligasi chorak finalida kuchli to‘qnashuv bo‘ladi!</div>
      <div class="tgme_widget_message_text">Yangi transfer mish-mishlari va murabbiy taktikasi tahlili.</div>
    `;
    const profile = parseTelegramPublicChannelProfile(html, 'futbol_uz');
    expect(profile.title).toBe('Futbol UZ');
    expect(profile.bio).toContain('jahon futboli');
    expect(profile.subscribers).toBe(42500);
    expect(profile.posts).toHaveLength(2);
  });

  it('scans a football channel @futbol_uz, extracts Brand DNA via LLM, and persists without TechTunez strings', async () => {
    const html = `
      <div class="tgme_channel_info_header_title"><span>Futbol UZ</span></div>
      <div class="tgme_channel_info_description">Futbol tahlili va transferlar</div>
      <div class="tgme_channel_info_counter"><span class="counter_value">18K</span><span class="counter_type">subscribers</span></div>
      <div class="tgme_widget_message_text">Real Madrid va Arsenal o‘yinidagi taktik o‘zgarishlar qanday natija berdi?</div>
    `;
    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: async () => html,
    } as Response);

    const db = {
      brandProfile: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'brand-futbol',
          name: 'Futbol UZ',
          researchPriorities: {},
        }),
        update: jest.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => ({
          id: 'brand-futbol',
          name: 'Futbol UZ',
          audience: data.audience,
          tone: data.tone,
          language: data.language,
          keywords: data.keywords,
          rules: data.rules,
          revision: 2,
        })),
      },
    };
    const router = {
      generate: jest.fn().mockResolvedValue({
        status: 'success',
        model: 'gemini-2.5-flash',
        text: JSON.stringify({
          niche: 'Football & Sports Analytics',
          audience: 'Uzbek football fans',
          primaryLanguage: 'uz',
          toneOfVoice: 'energetic, analytical',
          writingStyleRules: 'Short hooks, tactical breakdowns, football emojis',
          visualStyle: 'Stadium night floodlights, dramatic pitch photography, zero embedded text',
          contentPillars: ['Chempionlar ligasi', 'Taktika', 'Transferlar', 'Milliy terma jamoa', 'O‘yin natijalari'],
          defaultHashtags: ['#futbol', '#futboluz', '#sport', '#taktika', '#transfer'],
        }),
      }),
    };

    const service = new ChannelDnaService(db as never, router as never);
    const result = await service.scanChannel('brand-futbol', '@futbol_uz');

    expect(result.channel.username).toBe('@futbol_uz');
    expect(result.channel.postsAnalyzed).toBe(1);
    expect(result.dna.niche).toBe('Football & Sports Analytics');
    expect(result.dna.defaultHashtags).toEqual(['#futbol', '#futboluz', '#sport', '#taktika', '#transfer']);
    expect(JSON.stringify(result)).not.toMatch(/techtunez|tech_tunez/i);
    expect(db.brandProfile.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'brand-futbol' },
        data: expect.objectContaining({
          researchPriorities: expect.objectContaining({
            telegramHandle: '@futbol_uz',
            niche: 'Football & Sports Analytics',
          }),
        }),
      }),
    );
  });
});
