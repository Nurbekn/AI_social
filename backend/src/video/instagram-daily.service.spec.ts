jest.mock('../database/database.service', () => ({ DatabaseService: class {} }));
jest.mock('./flow-prompts', () => ({ FlowPromptsService: class {} }));
jest.mock('../publishing/instagram.service', () => ({ InstagramService: class {} }));
jest.mock('../publishing/telegram.service', () => ({ TelegramService: class {} }));
jest.mock('../creative/creative.service', () => ({ CreativeService: class {} }));
jest.mock('../creative/draft-image.service', () => ({
  TECHTUNEZ_VISUAL_STYLE: 'Dark modern editorial tech aesthetic (#0f1220, #7c5cff).',
}));
jest.mock('./video.service', () => ({ VideoService: class {} }));

import { Logger } from '@nestjs/common';
import { InstagramDailyService } from './instagram-daily.service';

const sampleIdea = {
  day: '2026-12-18',
  title: 'AI bilan 10x tezroq kod yozish',
  angle: 'Dasturchilar uchun zamonaviy AI oqimi.',
  dailyConcept: 'Dasturchilar uchun zamonaviy AI oqimi.',
  coldOpenHook: 'AI buni 3 soniyada qiladi',
  whyTrending: 'Dasturchilar vaqtni tejash yo‘llarini qidirmoqda.',
  recommendedDurationSec: 16 as const,
  recommendedHookStyle: 'cold_open' as const,
};

const samplePack = {
  dailyConcept: sampleIdea.angle,
  coldOpenHook: sampleIdea.coldOpenHook,
  visualAnchor: 'Dark desk, 35mm lens.',
  durationSec: 16,
  clipCount: 2,
  aspectRatio: '9:16' as const,
  clips: [
    { index: 1, timecode: '00:00-00:08', title: 'Klip 1', flowPrompt: 'p1', voiceoverUz: 'v1', transitionTip: 't1' },
    { index: 2, timecode: '00:08-00:16', title: 'Klip 2', flowPrompt: 'p2', voiceoverUz: 'v2', transitionTip: 't2' },
  ],
  musicPrompt: 'Tech pulse',
  fullVoiceoverUz: 'AI buni 3 soniyada qiladi\nv1\nv2',
  characterCount: 31,
};

describe('InstagramDailyService', () => {
  const prevScheduler = process.env.ENABLE_LOCAL_SCHEDULER;
  const prevZernio = process.env.ENABLE_ZERNIO_PUBLISHING;
  const prevPixabay = process.env.PIXABAY_API_KEY;

  beforeEach(() => {
    process.env.ENABLE_LOCAL_SCHEDULER = 'true';
    process.env.ENABLE_ZERNIO_PUBLISHING = 'true';
    delete process.env.PIXABAY_API_KEY;
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    if (prevScheduler === undefined) delete process.env.ENABLE_LOCAL_SCHEDULER;
    else process.env.ENABLE_LOCAL_SCHEDULER = prevScheduler;
    if (prevZernio === undefined) delete process.env.ENABLE_ZERNIO_PUBLISHING;
    else process.env.ENABLE_ZERNIO_PUBLISHING = prevZernio;
    if (prevPixabay === undefined) delete process.env.PIXABAY_API_KEY;
    else process.env.PIXABAY_API_KEY = prevPixabay;
  });

  function createFixture(options?: {
    existingPublication?: { id: string; externalId?: string } | null;
    video?: {
      autoAssembleFromPixabay: jest.Mock;
      publishReel: jest.Mock;
    };
  }) {
    const inboxStore = new Map<string, { evidence: unknown }>();
    const alertKeys = new Set<string>();
    const db = {
      automationPolicy: {
        findUnique: jest.fn().mockResolvedValue({ emergencyStop: false, officePaused: false }),
      },
      officeInboxItem: {
        findUnique: jest.fn().mockImplementation(({ where }: { where: { dedupeKey: string } }) =>
          Promise.resolve(inboxStore.get(where.dedupeKey) ?? null),
        ),
        upsert: jest.fn().mockImplementation(({ where, create, update }: { where: { dedupeKey: string }; create: { evidence: unknown }; update: { evidence: unknown } }) => {
          inboxStore.set(where.dedupeKey, { evidence: update.evidence ?? create.evidence });
          return Promise.resolve({});
        }),
      },
      ownerAlertDelivery: {
        createMany: jest.fn().mockImplementation(({ data }: { data: Array<{ id: string }> }) => {
          let count = 0;
          for (const item of data) {
            if (!alertKeys.has(item.id)) {
              alertKeys.add(item.id);
              count += 1;
            }
          }
          return Promise.resolve({ count });
        }),
        update: jest.fn().mockResolvedValue({}),
      },
      publication: {
        findFirst: jest.fn().mockResolvedValue(options?.existingPublication ?? null),
      },
    };
    const flow = {
      dailyIdea: jest.fn().mockResolvedValue(sampleIdea),
      create: jest.fn().mockResolvedValue(samplePack),
    };
    const instagram = {
      jpeg: jest.fn().mockResolvedValue(Buffer.from('jpeg-bytes')),
      getTarget: jest.fn().mockResolvedValue('ig-acc-1'),
      uploadMedia: jest.fn().mockResolvedValue('https://media.zernio.com/daily.jpg'),
      publishMedia: jest.fn().mockResolvedValue({ status: 'PUBLISHED', externalId: 'ig-post-99' }),
    };
    const telegram = {
      sendOwnerAlert: jest.fn().mockResolvedValue({ message_id: 1, chat: { id: 777 } }),
    };
    const creative = {
      render: jest.fn().mockResolvedValue(Buffer.from('local-png')),
    };
    const cloudflare = {
      entitlement: jest.fn().mockResolvedValue({ verified: true, funding: 'free', paidOveragePossible: false, maxRequestsPerHour: 20 }),
      generate: jest.fn().mockResolvedValue(Buffer.from('flux-png')),
    };
    const service = new InstagramDailyService(
      db as never,
      flow as never,
      instagram as never,
      telegram as never,
      creative as never,
      cloudflare as never,
      options?.video as never,
    );
    return { service, db, flow, instagram, telegram, creative, cloudflare };
  }

  it('10:00 catch-up generates idea + pack once and sends only 1 bot DM per day', async () => {
    const { service, flow, telegram, instagram } = createFixture();
    // 10:15 Asia/Tashkent (UTC+5) = 05:15 UTC
    const morning = new Date('2026-12-18T05:15:00Z');
    await service.tick(morning);
    await service.tick(new Date('2026-12-18T06:00:00Z'));

    expect(flow.dailyIdea).toHaveBeenCalledTimes(1);
    expect(flow.create).toHaveBeenCalledTimes(1);
    expect(telegram.sendOwnerAlert).not.toHaveBeenCalled();
    expect(instagram.publishMedia).not.toHaveBeenCalled();

    const status = await service.getStatus(morning);
    expect(status.prepStatus).toBe('READY');
    expect(status.outcome).toBe('PENDING');
    expect(status.nextMilestone).toBe('10:00');
  });

  it('20:00 fallback skips if an Instagram Reel was already published today', async () => {
    const { service, instagram, telegram } = createFixture({
      existingPublication: { id: 'pub-existing', externalId: 'ig-reel-7' },
    });
    // 10:00 prep first
    await service.tick(new Date('2026-12-18T05:15:00Z'));
    // 20:10 Asia/Tashkent = 15:10 UTC
    await service.tick(new Date('2026-12-18T15:10:00Z'));

    expect(instagram.publishMedia).not.toHaveBeenCalled();
    expect(telegram.sendOwnerAlert).not.toHaveBeenCalled();
    const status = await service.getStatus(new Date('2026-12-18T15:10:00Z'));
    expect(status.outcome).toBe('REEL_PUBLISHED');
    expect(status.nextMilestone).toBeNull();
  });

  it('20:00 fallback triggers auto dark-neon image post and bot DM if nothing was published today', async () => {
    const { service, cloudflare, instagram, telegram } = createFixture({ existingPublication: null });
    // 20:30 Asia/Tashkent = 15:30 UTC (boot catch-up runs both prep + fallback)
    const evening = new Date('2026-12-18T15:30:00Z');
    await service.tick(evening);
    // Second tick must NOT double-post
    await service.tick(new Date('2026-12-18T16:00:00Z'));

    expect(cloudflare.generate).toHaveBeenCalledTimes(1);
    expect(instagram.uploadMedia).toHaveBeenCalledTimes(1);
    expect(instagram.publishMedia).toHaveBeenCalledTimes(1);
    expect(instagram.publishMedia).toHaveBeenCalledWith(
      'ig-acc-1',
      expect.stringContaining(sampleIdea.title),
      [{ url: 'https://media.zernio.com/daily.jpg', type: 'image' }],
      'ig-daily-2026-12-18',
    );
    expect(telegram.sendOwnerAlert).toHaveBeenCalledTimes(1); // 20:00 confirmation only (no manual morning reminder)
    const status = await service.getStatus(evening);
    expect(status.outcome).toBe('AUTO_POST_PUBLISHED');
    expect(status.externalId).toBe('ig-post-99');
    expect(status.nextMilestone).toBeNull();
  });

  it('10:00 auto-publishes Pixabay Auto-Reel with live link DM (including boot/offline catch-up) and retries cleanly after 15-min cooldown on transient failure', async () => {
    process.env.PIXABAY_API_KEY = 'test-pixabay-key';
    const video = {
      autoAssembleFromPixabay: jest.fn().mockResolvedValue({
        filename: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.mp4',
        durationSec: 52,
        coverReady: true,
        caption: 'AI tools that save time\n\n#ai #coding',
        pack: samplePack,
      }),
      publishReel: jest.fn().mockResolvedValue({
        status: 'PUBLISHED',
        externalId: 'ig-reel-auto-1',
        permalink: 'https://www.instagram.com/reel/ABC123/',
        filename: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.mp4',
      }),
    };

    const { service, telegram, instagram } = createFixture({ existingPublication: null, video });
    // 10:25 Asia/Tashkent = 05:25 UTC (also exercises catch-up after 10:00)
    const morningCatchup = new Date('2026-12-18T05:25:00Z');
    await service.tick(morningCatchup);

    expect(video.autoAssembleFromPixabay).toHaveBeenCalledWith(
      expect.objectContaining({ language: 'en', editMode: 'informative_en' }),
    );
    expect(video.publishReel).toHaveBeenCalledWith({
      filename: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa.mp4',
      caption: 'AI tools that save time\n\n#ai #coding',
    });
    expect(instagram.publishMedia).not.toHaveBeenCalled();
    expect(telegram.sendOwnerAlert).toHaveBeenCalledTimes(1);
    expect(telegram.sendOwnerAlert.mock.calls[0][0]).toContain('Bugungi Instagram Reel joylandi');
    expect(telegram.sendOwnerAlert.mock.calls[0][0]).toContain('https://www.instagram.com/reel/ABC123/');
    const status = await service.getStatus(morningCatchup);
    expect(status.outcome).toBe('REEL_PUBLISHED');
    expect(status.externalId).toBe('ig-reel-auto-1');

    // Retry cooldown test: fails once at 10:25, skips at 10:30 (<15 min cooldown), succeeds at 10:45 (>=15 min)
    const retryVideo = {
      autoAssembleFromPixabay: jest
        .fn()
        .mockRejectedValueOnce(new Error('Transient network timeout'))
        .mockResolvedValueOnce({
          filename: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.mp4',
          durationSec: 50,
          coverReady: true,
          caption: 'Retry Reel\n\n#tech',
          pack: samplePack,
        }),
      publishReel: jest.fn().mockResolvedValue({
        status: 'PUBLISHED',
        externalId: 'ig-reel-retry-2',
        permalink: 'https://www.instagram.com/reel/RETRY2/',
        filename: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb.mp4',
      }),
    };
    const retryFixture = createFixture({ existingPublication: null, video: retryVideo });
    await retryFixture.service.tick(new Date('2026-12-18T05:25:00Z')); // fails (attempt 1)
    expect(retryVideo.autoAssembleFromPixabay).toHaveBeenCalledTimes(1);
    await retryFixture.service.tick(new Date('2026-12-18T05:30:00Z')); // cooldown active
    expect(retryVideo.autoAssembleFromPixabay).toHaveBeenCalledTimes(1);
    await retryFixture.service.tick(new Date('2026-12-18T05:45:00Z')); // retries & succeeds (attempt 2)
    expect(retryVideo.autoAssembleFromPixabay).toHaveBeenCalledTimes(2);
    const retryStatus = await retryFixture.service.getStatus(new Date('2026-12-18T05:45:00Z'));
    expect(retryStatus.outcome).toBe('REEL_PUBLISHED');
    expect(retryStatus.externalId).toBe('ig-reel-retry-2');
  });
});
