jest.mock('../database/database.service', () => ({ DatabaseService: class {} }));
jest.mock('../studio/studio.service', () => ({ StudioService: class {} }));
jest.mock('../studio/local-media', () => ({ probe: jest.fn() }));
jest.mock('./telegram.service', () => ({ TelegramService: class {} }));
jest.mock('sharp', () => jest.fn());

import sharp from 'sharp';
import { fitTelegramMediaCaption, PublicationMediaService } from './publication-media.service';
import {
  appendChannelFooter,
  channelFooterFor,
  sanitizeTelegramHtml,
  stripTelegramHtml,
  truncateTelegramHtml,
} from './telegram-html';

const HANDLE = '@tech_tunez';
const FOOTER = channelFooterFor(HANDLE);

function countBalancedTags(html: string, tag: string) {
  const opens = (html.match(new RegExp(`<${tag}(?:\\s[^>]*)?>`, 'g')) ?? []).length;
  const closes = (html.match(new RegExp(`</${tag}>`, 'g')) ?? []).length;
  return { opens, closes };
}

describe('Telegram HTML formatting & fitTelegramMediaCaption', () => {
  it('whitelists safe Telegram HTML tags and escapes disallowed tags, bad hrefs, and stray entities', () => {
    const raw =
      '<b>Hook</b> <i>note</i> <u>u</u> <s>s</s> <tg-spoiler>ans</tg-spoiler> <code>x & y < z</code> ' +
      '<a href="https://t.me/tech_tunez">link</a> ' +
      '<a href="javascript:alert(1)">bad</a> ' +
      '<script>evil()</script> <b onclick="x">nope</b>';
    const safe = sanitizeTelegramHtml(raw);
    expect(safe).toContain('<b>Hook</b>');
    expect(safe).toContain('<i>note</i>');
    expect(safe).toContain('<tg-spoiler>ans</tg-spoiler>');
    expect(safe).toContain('<code>x &amp; y &lt; z</code>');
    expect(safe).toContain('<a href="https://t.me/tech_tunez">link</a>');
    expect(safe).not.toContain('<script>');
    expect(safe).toContain('&lt;script&gt;');
    expect(safe).not.toContain('<a href="javascript:');
    expect(safe).not.toContain('<b onclick=');
    expect(stripTelegramHtml('<b>Salom</b> &amp; <i>dunyo</i>')).toBe('Salom & dunyo');
  });

  it('closes unclosed and misnested tags cleanly', () => {
    expect(sanitizeTelegramHtml('<b><i>Salom</b>')).toBe('<b><i>Salom</i></b>');
    expect(sanitizeTelegramHtml('<tg-spoiler>Sir')).toBe('<tg-spoiler>Sir</tg-spoiler>');
  });

  it('deduplicates dynamic channel footer and omits footer when handle is absent', () => {
    expect(appendChannelFooter('Salom', HANDLE)).toBe(`Salom${FOOTER}`);
    expect(appendChannelFooter('Salom\n\n📲 @tech_tunez', HANDLE)).toBe('Salom\n\n📲 @tech_tunez');
    expect(appendChannelFooter('Batafsil: https://t.me/tech_tunez', HANDLE)).toBe('Batafsil: https://t.me/tech_tunez');
    expect(appendChannelFooter('Salom', null)).toBe('Salom');
    expect(fitTelegramMediaCaption('Salom', [], 1024, null)).toBe('Salom');
  });

  it('fits a 1050-char Telegram draft with source URL cleanly within 1024 chars preserving footer', () => {
    const body = Array.from({ length: 150 }, (_, i) => `word${i}`).join(' ');
    expect(body.length).toBeGreaterThan(1050);
    const url = 'https://example.com/articles/ai-update-2026';

    const fitted = fitTelegramMediaCaption(body, [url], 1024, HANDLE);
    expect(fitted.length).toBeLessThanOrEqual(1024);
    expect(fitted.endsWith(`\n\n${url}${FOOTER}`)).toBe(true);
    expect((fitted.match(/@tech_tunez/g) ?? []).length).toBe(1);
  });

  it('trims >1024-char HTML captions without cutting mid-tag or leaving unclosed tags', () => {
    const html =
      '<b>Katta sarlavha!</b> ' +
      '<i>' + 'AI dunyosi tez o‘zgaryapti va '.repeat(25) + '</i> ' +
      '<tg-spoiler>' + 'Yashirin maslahat: doim tekshiring va '.repeat(20) + '</tg-spoiler>' +
      FOOTER;
    expect(html.length).toBeGreaterThan(1024);

    const fitted = fitTelegramMediaCaption(html, [], 1024, HANDLE);
    expect(fitted.length).toBeLessThanOrEqual(1024);
    expect(fitted.endsWith(FOOTER)).toBe(true);
    expect((fitted.match(/@tech_tunez/g) ?? []).length).toBe(1);
    for (const tag of ['b', 'i', 'tg-spoiler']) {
      const { opens, closes } = countBalancedTags(fitted, tag);
      expect(opens).toBe(closes);
    }
    expect(fitted).not.toMatch(/<[^>]*$/);
  });

  it('drops trailing URLs rather than cutting mid-URL when URLs exceed remaining budget', () => {
    const body = 'Muhim yangilik matni bu yerda joylashgan bo‘lib, qisqacha izoh beradi.';
    const longUrl1 = 'https://example.com/' + 'a'.repeat(500);
    const longUrl2 = 'https://example.com/' + 'b'.repeat(500);
    const fitted = fitTelegramMediaCaption(body, [longUrl1, longUrl2], 1024, HANDLE);
    expect(fitted.length).toBeLessThanOrEqual(1024);
    expect(fitted).toContain(longUrl1);
    expect(fitted).not.toContain(longUrl2);
    expect(fitted).not.toContain('bbbbbb');
    expect(fitted.endsWith(FOOTER)).toBe(true);
  });

  it('truncateTelegramHtml never leaves trailing partial tags on tight budgets', () => {
    const trimmed = truncateTelegramHtml('<b>Salom</b> <i>uzun matn bu yerda</i>', 24);
    expect(trimmed.length).toBeLessThanOrEqual(24);
    expect(trimmed).not.toMatch(/<[^>]*$/);
    expect(countBalancedTags(trimmed, 'b').opens).toBe(countBalancedTags(trimmed, 'b').closes);
    expect(countBalancedTags(trimmed, 'i').opens).toBe(countBalancedTags(trimmed, 'i').closes);
  });

  it('resolves numeric Telegram chatId to public @username via getChat (cached) for dynamic footer', async () => {
    const db = {
      brandProfile: { findFirst: jest.fn().mockResolvedValue({ researchPriorities: {} }) },
      integrationTarget: { findFirst: jest.fn().mockResolvedValue({ targetId: '-1001234567890' }) },
      contentDraft: {
        findUnique: jest.fn().mockResolvedValue({
          id: '11111111-1111-4111-8111-111111111111',
          brand: 'TechTunez',
          platform: 'telegram',
          text: 'Bugungi yangilik!',
          sourceUrls: [],
          publishingTextOnly: true,
          publishingProjectId: null,
          publishingTaskId: null,
          activeImageId: null,
          image: null,
          revision: 1,
        }),
      },
    };
    const telegram = {
      getChatUsername: jest.fn().mockResolvedValue('tech_tunez'),
    };
    const service = new PublicationMediaService(db as never, {} as never, telegram as never);
    const first = await service.prepare('11111111-1111-4111-8111-111111111111', 'telegram', 1);
    const second = await service.prepare('11111111-1111-4111-8111-111111111111', 'telegram', 1);

    expect(first.caption).toContain('📲 @tech_tunez');
    expect(second.caption).toContain('📲 @tech_tunez');
    expect(telegram.getChatUsername).toHaveBeenCalledTimes(1);
    expect(telegram.getChatUsername).toHaveBeenCalledWith('-1001234567890');
  });

  it('includes "@tech_tunez" footer on final Telegram sendPhoto caption via explicit targetId and retries if getChat transiently fails', async () => {
    const fakeJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
    (sharp as unknown as jest.Mock).mockReturnValue({
      metadata: jest.fn().mockResolvedValue({ width: 1080, height: 1080, format: 'jpeg' }),
    });

    const db = {
      brandProfile: { findFirst: jest.fn().mockResolvedValue({ researchPriorities: {} }) },
      integrationTarget: { findFirst: jest.fn().mockResolvedValue(null) },
      draftImageAsset: { findUnique: jest.fn().mockResolvedValue({ provider: 'real-photo', status: 'READY', detail: 'Openverse' }) },
      contentDraft: {
        findUnique: jest.fn().mockResolvedValue({
          id: '22222222-2222-4222-8222-222222222222',
          brand: 'TechTunez',
          platform: 'telegram',
          text: '<b>GitHub Copilot</b> yangi imkoniyatlarni taqdim etdi.',
          sourceUrls: [],
          publishingTextOnly: false,
          publishingProjectId: null,
          publishingTaskId: null,
          activeImageId: 'asset-1',
          activeImage: { bytes: fakeJpeg },
          image: null,
          revision: 3,
        }),
      },
    };
    const telegram = {
      getChatUsername: jest
        .fn()
        .mockRejectedValueOnce(new Error('transient timeout'))
        .mockResolvedValueOnce('tech_tunez'),
    };
    const service = new PublicationMediaService(db as never, {} as never, telegram as never);

    // First call hits transient getChat failure (must NOT negative-cache null).
    await service.prepare('22222222-2222-4222-8222-222222222222', 'telegram', 3, false, '-100999888777');
    // Second call resolves @tech_tunez and attaches it to the photo manifest caption.
    const manifest = await service.prepare(
      '22222222-2222-4222-8222-222222222222',
      'telegram',
      3,
      false,
      '-100999888777',
    );

    expect(manifest.kind).toBe('images');
    expect(manifest.caption).toContain('<b>GitHub Copilot</b>');
    expect(manifest.caption).toContain('📲 @tech_tunez');
    expect(telegram.getChatUsername).toHaveBeenCalledTimes(2);
    expect(telegram.getChatUsername).toHaveBeenLastCalledWith('-100999888777');

    // Verify TelegramService.publishPhoto sends FormData with "@tech_tunez" in sendPhoto caption.
    const originalFetch = global.fetch;
    const prevToken = process.env.TELEGRAM_BOT_TOKEN;
    process.env.TELEGRAM_BOT_TOKEN = '123456:ABC-DEF1234ghIkl-zyx57W2v1u123ew11';
    let sentCaption = '';
    global.fetch = jest.fn().mockImplementation((url: string, init?: RequestInit) => {
      if (url.endsWith('/sendPhoto') && init?.body instanceof FormData) {
        const rawCaption = init.body.get('caption');
        sentCaption = typeof rawCaption === 'string' ? rawCaption : '';
        return Promise.resolve(
          new Response(
            JSON.stringify({ ok: true, result: { message_id: 42, chat: { id: -100999888777 } } }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(new Response('', { status: 404 }));
    });
    try {
      const { TelegramService } = jest.requireActual<typeof import('./telegram.service')>('./telegram.service');
      const realTelegram = new TelegramService(db as never);
      if (manifest.kind === 'images') {
        await realTelegram.publishPhoto('-100999888777', manifest.caption, manifest.images[0]);
      }
      expect(sentCaption).toContain('📲 @tech_tunez');
    } finally {
      global.fetch = originalFetch;
      if (prevToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
      else process.env.TELEGRAM_BOT_TOKEN = prevToken;
    }
  });
});
