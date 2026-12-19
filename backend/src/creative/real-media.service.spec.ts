jest.mock('../database/database.service', () => ({ DatabaseService: class {} }));
jest.mock('sharp', () => jest.fn());

import {
  RealMediaService,
  extractRealImagesFromHtml,
  extractRealVideoFromHtml,
  extractSearchEntities,
  extractSearchSubject,
  extractStockVideoQuery,
  isValidMp4Buffer,
  stripHtmlTags,
} from './real-media.service';
import {
  buildPhotorealisticFallbackPrompt,
  DraftImageService,
  graphicSubtitle,
} from './draft-image.service';

describe('RealMediaService extraction & real_first priority', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('extracts og:video, twitter:player:stream, and MP4 sources from HTML', () => {
    const html = `
      <meta property="og:video:secure_url" content="https://cdn.example.com/clips/match.mp4" />
      <meta name="twitter:player:stream" content="https://cdn.example.com/clips/highlight.mp4" />
      <video><source src="/media/goal.mp4" type="video/mp4" /></video>
    `;
    expect(extractRealVideoFromHtml(html, 'https://news.example.com/post/1')).toEqual([
      'https://cdn.example.com/clips/match.mp4',
      'https://cdn.example.com/clips/highlight.mp4',
      'https://news.example.com/media/goal.mp4',
    ]);
  });

  it('extracts high-res og:image / twitter:image / article imgs while skipping icons, SVGs, and <400px thumbnails', () => {
    const html = `
      <meta property="og:image" content="https://cdn.example.com/hero-1200x630.jpg" />
      <meta name="twitter:image" content="https://cdn.example.com/favicon.ico" />
      <img src="https://cdn.example.com/logo.svg" width="800" />
      <img src="https://cdn.example.com/thumb-150x150.jpg" />
      <img src="https://cdn.example.com/small.jpg" width="120" height="120" />
      <img src="https://cdn.example.com/article-photo.jpg" width="1200" height="800" />
    `;
    expect(extractRealImagesFromHtml(html, 'https://news.example.com/post/1')).toEqual([
      'https://cdn.example.com/hero-1200x630.jpg',
      'https://cdn.example.com/article-photo.jpg',
    ]);
  });

  it('extracts clean real-world entity subjects and validates MP4 magic bytes', () => {
    expect(extractSearchSubject('Yangi #futbol Lionel Messi Inter Miami haqida https://t.me/x')).toBe(
      'Lionel Messi Inter Miami',
    );
    expect(isValidMp4Buffer(Buffer.from('\x00\x00\x00\x18ftypisom\x00\x00\x00\x00'))).toBe(true);
    expect(isValidMp4Buffer(Buffer.from('not an mp4 file'))).toBe(false);
  });

  it('searches in strict priority order: Real Video -> Real Article Photo -> Wikimedia', async () => {
    global.fetch = jest.fn().mockImplementation(async (url: string, init?: RequestInit) => {
      if (url === 'https://news.example.com/story') {
        return new Response(
          `<html>
            <meta property="og:video" content="https://cdn.example.com/video.mp4" />
            <meta property="og:image" content="https://cdn.example.com/photo.jpg" />
          </html>`,
          { status: 200, headers: { 'content-type': 'text/html' } },
        );
      }
      if (url === 'https://cdn.example.com/video.mp4' && init?.method === 'HEAD') {
        return new Response(null, {
          status: 200,
          headers: { 'content-type': 'video/mp4', 'content-length': '1048576' },
        });
      }
      if (url.startsWith('https://en.wikipedia.org/w/api.php')) {
        return new Response(
          JSON.stringify({
            query: {
              pages: {
                '1': {
                  title: 'Lionel Messi',
                  thumbnail: { source: 'https://upload.wikimedia.org/messi.jpg', width: 1200, height: 800 },
                },
              },
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } },
        );
      }
      return new Response('', { status: 404 });
    });

    const service = new RealMediaService({} as never);
    const candidates = await service.searchRealMedia({
      query: 'Lionel Messi',
      sourceUrls: ['https://news.example.com/story'],
      mediaType: 'all',
    });

    expect(candidates.map((c) => c.sourceBadge)).toEqual([
      'Yangilik videosi',
      'Maqola rasmi',
      'Wikimedia',
    ]);
    expect(candidates[0].mediaType).toBe('video');
    expect(candidates[1].mediaType).toBe('photo');
    expect(candidates[2].mediaType).toBe('photo');
  });

  it('DraftImageService.prepareRealFirst uses real media first and falls back to AI FLUX.1 only when none exist', async () => {
    const db = {
      contentDraft: {
        findUnique: jest.fn().mockResolvedValue({
          id: '11111111-1111-4111-8111-111111111111',
          topic: 'Lionel Messi',
          sourceUrls: ['https://news.example.com/story'],
          revision: 2,
        }),
      },
    };
    const realMedia = {
      searchRealMedia: jest.fn().mockResolvedValue([
        {
          url: 'https://upload.wikimedia.org/messi.jpg',
          previewUrl: 'https://upload.wikimedia.org/messi.jpg',
          mediaType: 'photo',
          sourceBadge: 'Wikimedia',
        },
      ]),
      attachRealMedia: jest.fn().mockResolvedValue({ id: 'asset-real', status: 'READY' }),
    };

    const service = new DraftImageService(db as never, {} as never, {} as never, {} as never, realMedia as never);
    const prepareSpy = jest.spyOn(service, 'prepare').mockResolvedValue({ id: 'asset-ai', status: 'READY' } as never);

    const realResult = await service.prepareRealFirst('11111111-1111-4111-8111-111111111111');
    expect(realResult.usedFallbackAi).toBe(false);
    expect(realResult.sourceBadge).toBe('Wikimedia');
    expect(prepareSpy).not.toHaveBeenCalled();

    // When zero real candidates exist, fall back to AI FLUX.1 with HTML-free customPrompt and disableLocalFallback
    realMedia.searchRealMedia.mockResolvedValueOnce([]);
    const fallbackResult = await service.prepareRealFirst('11111111-1111-4111-8111-111111111111');
    expect(fallbackResult.usedFallbackAi).toBe(true);
    expect(fallbackResult.sourceBadge).toBe('AI FLUX.1');
    expect(prepareSpy).toHaveBeenCalledWith(
      '11111111-1111-4111-8111-111111111111',
      expect.objectContaining({
        kind: 'GENERATED',
        expectedRevision: 2,
        disableLocalFallback: true,
        customPrompt: expect.stringContaining('Lionel Messi') as unknown as string,
      }),
    );
  });

  it('extracts concrete proper noun from HTML-wrapped Uzbek draft ("<b>GitHub Copilot yordamida...</b>" -> "GitHub Copilot") and never queries raw generic Uzbek', async () => {
    expect(extractSearchSubject('<b>GitHub Copilot yordamida kod yozish tezlashdi</b>')).toBe(
      'GitHub Copilot',
    );
    expect(extractSearchEntities('<i>Bugun</i> <code>NVIDIA</code> va <tg-spoiler>OpenAI</tg-spoiler> haqida')).toEqual([
      'NVIDIA',
      'OpenAI',
    ]);
    expect(extractSearchSubject('Gianluigi Donnarumma PSG tarkibida ajoyib o‘yin ko‘rsatdi')).toBe(
      'Gianluigi Donnarumma',
    );

    const genericSubject = extractSearchSubject("So'nggi texnologik yangiliklar va IT trendlari");
    expect(genericSubject).not.toContain("So'nggi");
    expect(genericSubject).not.toContain('yangiliklar');
    expect(genericSubject).toBe('software technology');

    const requestedUrls: string[] = [];
    global.fetch = jest.fn().mockImplementation((url: string) => {
      requestedUrls.push(url);
      if (url.startsWith('https://api.openverse.org/v1/images/')) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              results: [
                { title: 'Tiny', url: 'https://img.example.com/tiny.jpg', width: 120, height: 120, filetype: 'jpg' },
                { title: 'Vector', url: 'https://img.example.com/icon.svg', width: 1000, height: 1000, filetype: 'svg' },
                { title: 'Real Photo', url: 'https://img.example.com/copilot-real.jpg', thumbnail: 'https://img.example.com/copilot-thumb.jpg', width: 1400, height: 900, filetype: 'jpg' },
              ],
            }),
            { status: 200, headers: { 'content-type': 'application/json' } },
          ),
        );
      }
      return Promise.resolve(new Response('', { status: 404 }));
    });

    const service = new RealMediaService({} as never);
    const results = await service.searchRealMedia({
      query: '<b>GitHub Copilot yordamida kod yozish tezlashdi</b>',
      mediaType: 'photo',
    });

    expect(requestedUrls.some((u) => u.includes('GitHub_Copilot') || u.includes('GitHub+Copilot'))).toBe(true);
    expect(requestedUrls.some((u) => u.includes('yordamida') || u.includes('%3Cb%3E'))).toBe(false);
    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      url: 'https://img.example.com/copilot-real.jpg',
      sourceBadge: 'Openverse',
      mediaType: 'photo',
    });
  });

  it('strips all HTML tags (<b>, <i>, <code>, <tg-spoiler>) so zero raw HTML tags appear in fallback prompts or graphics', () => {
    const htmlTitle = '<b>GitHub Copilot</b> yangiliklari';
    const htmlBody = '<b>GitHub Copilot</b> <i>yordamida</i> <code>TypeScript</code> va <tg-spoiler>AI</tg-spoiler> tezroq ishlaydi.';

    const prompt = buildPhotorealisticFallbackPrompt(htmlTitle, htmlBody);
    const subtitle = graphicSubtitle(htmlBody, htmlTitle);
    const stripped = stripHtmlTags(htmlBody);

    for (const output of [prompt, subtitle, stripped]) {
      expect(output).not.toMatch(/<\/?(?:b|i|code|tg-spoiler|a)\b/i);
      expect(output).not.toContain('<b>');
      expect(output).not.toContain('</b>');
    }
    expect(prompt).toContain('GitHub Copilot');
    expect(subtitle).toContain('GitHub Copilot');
  });

  it('extracts clean stock-video queries, rejects off-topic tags (clouds/nature/office desk), and fetches 6 distinct Pixabay HD MP4 clips', async () => {
    const prevKey = process.env.PIXABAY_API_KEY;
    process.env.PIXABAY_API_KEY = 'test-pixabay-key';
    try {
      const q = extractStockVideoQuery('Cinematic 9:16 vertical close-up shot of developer coding dark laptop screen');
      expect(q).toBe('developer coding dark');

      global.fetch = jest.fn().mockImplementation((url: string) => {
        if (url.startsWith('https://pixabay.com/api/videos/')) {
          return Promise.resolve(
            new Response(
              JSON.stringify({
                hits: [
                  {
                    id: 97,
                    tags: 'subscribe, green screen, like button, overlay',
                    duration: 10,
                    videos: {
                      medium: { url: 'https://cdn.pixabay.com/video/97.mp4', width: 1280, height: 720 },
                    },
                  },
                  {
                    id: 96,
                    tags: 'fitness, workout, yoga, smartphone',
                    duration: 10,
                    videos: {
                      medium: { url: 'https://cdn.pixabay.com/video/96.mp4', width: 1280, height: 720 },
                    },
                  },
                  {
                    id: 98,
                    tags: 'clouds, sky, mountain, nature',
                    duration: 12,
                    videos: {
                      medium: { url: 'https://cdn.pixabay.com/video/98.mp4', width: 1280, height: 720 },
                    },
                  },
                  {
                    id: 99,
                    tags: 'coding, short',
                    duration: 3,
                    videos: {
                      medium: { url: 'https://cdn.pixabay.com/video/99.mp4', width: 1280, height: 720 },
                    },
                  },
                  {
                    id: 101,
                    tags: 'microchip, circuit, hardware',
                    duration: 10,
                    videos: {
                      medium: { url: 'https://cdn.pixabay.com/video/101.mp4', width: 1280, height: 720 },
                    },
                  },
                  {
                    id: 102,
                    tags: 'circuit board, electronics, chip',
                    duration: 12,
                    videos: {
                      medium: { url: 'https://cdn.pixabay.com/video/102.mp4', width: 1280, height: 720 },
                    },
                  },
                  {
                    id: 103,
                    tags: 'server room, rack, data',
                    duration: 9,
                    videos: {
                      medium: { url: 'https://cdn.pixabay.com/video/103.mp4', width: 1280, height: 720 },
                    },
                  },
                  {
                    id: 104,
                    tags: 'coding, developer, dark',
                    duration: 14,
                    videos: {
                      medium: { url: 'https://cdn.pixabay.com/video/104.mp4', width: 1280, height: 720 },
                    },
                  },
                  {
                    id: 105,
                    tags: 'smartphone, technology, screen',
                    duration: 8,
                    videos: {
                      medium: { url: 'https://cdn.pixabay.com/video/105.mp4', width: 1280, height: 720 },
                    },
                  },
                  {
                    id: 106,
                    tags: 'robot, artificial, hardware',
                    duration: 11,
                    videos: {
                      medium: { url: 'https://cdn.pixabay.com/video/106.mp4', width: 1280, height: 720 },
                    },
                  },
                ],
              }),
              { status: 200, headers: { 'content-type': 'application/json' } },
            ),
          );
        }
        return Promise.resolve(new Response('', { status: 404 }));
      });

      const service = new RealMediaService({} as never);
      const clips = await service.fetchDistinctPixabayClips(
        ['microchip', 'circuit board', 'server room', 'coding', 'smartphone', 'robot'],
        { count: 6, brandFallbackQueries: ['hardware', 'technology'] },
      );

      expect(clips).toHaveLength(6);
      expect(new Set(clips.map((c) => c.id)).size).toBe(6);
      expect(clips.map((c) => c.id)).not.toContain('98');
      expect(clips.map((c) => c.id)).not.toContain('99');
      expect(clips.map((c) => c.id)).toEqual(['101', '102', '103', '104', '105', '106']);
    } finally {
      if (prevKey === undefined) delete process.env.PIXABAY_API_KEY;
      else process.env.PIXABAY_API_KEY = prevKey;
    }
  });
});
