jest.mock('../database/database.service', () => ({ DatabaseService: class {} }));
jest.mock('../publishing/telegram.service', () => ({ TelegramService: class {} }));
jest.mock('../publishing/instagram.service', () => ({ InstagramService: class {} }));

import { MetricsSyncService } from './metrics-sync.service';

describe('MetricsSyncService', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  it('syncs Telegram subscribers + public post metrics and gracefully handles Zernio plan limits while backfilling Reels', async () => {
    const db = {
      brandProfile: {
        findUnique: jest.fn().mockResolvedValue({ id: 'brand-1', name: 'TechTunez' }),
        findFirst: jest.fn().mockResolvedValue({ id: 'brand-1', name: 'TechTunez' }),
      },
      automationPolicy: {
        findUnique: jest.fn().mockResolvedValue({ setupBrandId: 'brand-1' }),
      },
      audienceSnapshot: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'snap-1' }),
      },
      publication: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([
            {
              id: 'pub-tg-1',
              draftId: 'draft-tg-1',
              platform: 'telegram',
              targetId: '-1001234567890',
              externalId: '-1001234567890:42',
              publishedAt: new Date('2026-12-18T10:00:00.000Z'),
              createdAt: new Date('2026-12-18T10:00:00.000Z'),
            },
          ])
          .mockResolvedValueOnce([
            {
              id: 'pub-ig-1',
              draftId: 'draft-ig-1',
              platform: 'instagram',
              targetId: 'ig-target-1',
              externalId: 'zernio-post-1',
              publishedAt: new Date('2026-12-19T06:00:00.000Z'),
              createdAt: new Date('2026-12-19T06:00:00.000Z'),
            },
          ]),
        findFirst: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockResolvedValue({ id: 'pub-ig-1' }),
      },
      officeInboxItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            dedupeKey: 'instagram-daily-plan:2026-12-19',
            createdAt: new Date('2026-12-19T06:00:00.000Z'),
            evidence: {
              dayKey: '2026-12-19',
              outcome: 'REEL_PUBLISHED',
              externalId: 'zernio-post-1',
              idea: { title: 'AI kelajagi Reel', hook: '3 ta sir' },
              pack: { instagramCaption: 'AI kelajagi #techtunez' },
              updatedAt: '2026-12-19T06:00:00.000Z',
            },
          },
        ]),
      },
      contentDraft: {
        upsert: jest.fn().mockResolvedValue({ id: 'draft-ig-1', revision: 1 }),
      },
      contentMetric: {
        upsert: jest.fn().mockResolvedValue({ id: 'metric-1' }),
      },
    };
    const telegram = {
      getTarget: jest.fn().mockResolvedValue('-1001234567890'),
      getChatUsername: jest.fn().mockResolvedValue('tech_tunez'),
      memberCount: jest.fn().mockResolvedValue(1540),
    };
    const instagram = {
      getTarget: jest.fn().mockResolvedValue('ig-target-1'),
      listPublishedPosts: jest.fn().mockResolvedValue([
        {
          zernioPostId: 'zernio-post-2',
          platformPostId: '180000000001',
          platformPostUrl: 'https://www.instagram.com/reel/ABC123/',
          content: 'Yangi AI vositasi\n#ai #techtunez',
          format: 'reels',
          publishedAt: new Date('2026-12-19T05:00:00.000Z'),
        },
      ]),
      postAnalytics: jest.fn().mockRejectedValue(new Error('403 Analytics add-on required on current plan')),
    };

    global.fetch = jest.fn().mockResolvedValue({
      ok: true,
      text: async () => `
        <div data-post="tech_tunez/42">
          <span class="tgme_widget_message_views">890</span>
          <span class="tgme_reaction"><i>🔥</i>23</span>
        </div>
      `,
    } as Response);

    const service = new MetricsSyncService(db as never, telegram as never, instagram as never);
    const res = await service.syncAll({ platform: 'all', brandId: 'brand-1' });

    expect(res.telegram.subscribers).toBe(1540);
    expect(res.telegram.postsUpdated).toBe(1);
    expect(telegram.getChatUsername).toHaveBeenCalledWith('-1001234567890');
    expect(service.getTelegramUsername()).toBe('tech_tunez');
    expect(db.audienceSnapshot.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ followers: 1540, account: '-1001234567890' }),
      }),
    );
    expect(db.contentMetric.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          publicationId: 'pub-tg-1',
          views: 890,
          reactions: 23,
          source: 'telegram-public',
        }),
      }),
    );
    expect(res.instagram.reelsBackfilled).toBe(2);
    expect(res.instagram.warning).toContain('Zernio');
    expect(service.getStatus().lastSyncedAt).toBe(res.syncedAt);
  });
});
