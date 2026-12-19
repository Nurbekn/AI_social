jest.mock('../database/database.service', () => ({ DatabaseService: class {} }));
jest.mock('../atlas-command/atlas-command.service', () => ({ AtlasCommandService: class {} }));
jest.mock('../content/content.service', () => ({ ContentService: class {} }));
jest.mock('../creative/draft-image.service', () => ({
  DraftImageService: class {},
  TECHTUNEZ_VISUAL_STYLE: 'Dark modern editorial tech aesthetic (#0f1220, #7c5cff).',
}));
jest.mock('../publishing/publishing.service', () => ({ PublishingService: class {} }));

import { AtlasToolsService, serializeAtlasModelData } from './atlas-tools';

const DRAFT_ID = '11111111-1111-4111-8111-111111111111';

describe('AtlasToolsService image generation & publish chaining', () => {
  it('generate_image calls DraftImageService.prepare with GENERATED and returns updatedDraftRevision', async () => {
    const content = {
      findOne: jest.fn().mockResolvedValue({ id: DRAFT_ID, topic: 'AI kelajagi', revision: 2 }),
    };
    const images = {
      prepare: jest.fn().mockResolvedValue({
        id: 'asset-1',
        draftId: DRAFT_ID,
        kind: 'GENERATED',
        status: 'READY',
        appliedRevision: 3,
      }),
    };
    const service = new AtlasToolsService({} as never, {} as never, content as never, {} as never, images as never);

    const outcome = await service.execute('generate_image', { draftId: DRAFT_ID }, 'req-1', 'auto');
    expect(outcome.ok).toBe(true);
    expect(images.prepare).toHaveBeenCalledWith(
      DRAFT_ID,
      expect.objectContaining({
        kind: 'GENERATED',
        expectedRevision: 2,
        customPrompt: expect.stringContaining('AI kelajagi'),
      }),
    );
    expect((outcome.data as { updatedDraftRevision: number }).updatedDraftRevision).toBe(3);
    expect(outcome.execution).toEqual({ type: 'IMAGE_ASSET', data: expect.objectContaining({ id: 'asset-1' }) });
  });

  it('publish_draft with withImage: true generates image first and publishes with incremented revision', async () => {
    const db = {
      contentDraft: {
        findUnique: jest.fn().mockResolvedValue({ activeImageId: null, topic: 'AI xavfsizligi', revision: 4 }),
      },
    };
    const images = {
      prepare: jest.fn().mockResolvedValue({
        id: 'asset-2',
        draftId: DRAFT_ID,
        kind: 'GENERATED',
        status: 'READY',
        appliedRevision: 5,
      }),
    };
    const actions = {
      executeOwner: jest.fn().mockResolvedValue({ type: 'RESULT', reply: 'Joylandi', data: { status: 'PUBLISHED' } }),
    };
    const service = new AtlasToolsService(db as never, actions as never, {} as never, {} as never, images as never);

    const outcome = await service.execute(
      'publish_draft',
      { draftId: DRAFT_ID, revision: 4, withImage: true },
      'req-2',
      'auto',
    );
    expect(outcome.ok).toBe(true);
    expect(images.prepare).toHaveBeenCalledTimes(1);
    expect(actions.executeOwner).toHaveBeenCalledWith(`telegramga joyla ${DRAFT_ID} v5`, 'req-2', 'auto');
  });

  it('publish_draft with withImage: true clears publishingTextOnly when an image is already attached', async () => {
    const db = {
      contentDraft: {
        findUnique: jest.fn().mockResolvedValue({
          activeImageId: 'asset-existing',
          publishingTextOnly: true,
          topic: 'AI yangiliklari',
          revision: 6,
        }),
        update: jest.fn().mockResolvedValue({ revision: 7 }),
      },
    };
    const images = { prepare: jest.fn() };
    const actions = {
      executeOwner: jest.fn().mockResolvedValue({ type: 'RESULT', reply: 'Joylandi', data: { status: 'PUBLISHED' } }),
    };
    const service = new AtlasToolsService(db as never, actions as never, {} as never, {} as never, images as never);

    const outcome = await service.execute(
      'publish_draft',
      { draftId: DRAFT_ID, revision: 6, withImage: true },
      'req-3',
      'auto',
    );
    expect(outcome.ok).toBe(true);
    expect(images.prepare).not.toHaveBeenCalled();
    expect(db.contentDraft.update).toHaveBeenCalledWith({
      where: { id: DRAFT_ID },
      data: { publishingTextOnly: false, revision: { increment: 1 } },
      select: { revision: true },
    });
    expect(actions.executeOwner).toHaveBeenCalledWith(`telegramga joyla ${DRAFT_ID} v7`, 'req-3', 'auto');
  });
});

describe('AtlasToolsService list_schedules timezone accuracy', () => {
  it('returns exact Asia/Tashkent publicationSlots (10:28 / 14:00 / 20:00) matching Rejada and annotates 60m-prior setup-reserve prep jobs', async () => {
    const env = {
      ...process.env,
      OWNER_TIMEZONE: 'Asia/Tashkent',
      ENABLE_LOCAL_SCHEDULER: 'true',
      ENABLE_AUTONOMOUS_PUBLISHING: 'true',
      ENABLE_TELEGRAM_PUBLISHING: 'true',
    };
    const override = jest.replaceProperty(process, 'env', env);
    jest.useFakeTimers().setSystemTime(new Date('2026-12-19T04:00:00.000Z')); // 09:00 Asia/Tashkent
    try {
      const db = {
        scheduledPublicationSlot: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'brand-1:telegram:2026-12-19:10:28',
              platform: 'telegram',
              status: 'PUBLISHED',
              scheduledAt: new Date('2026-12-19T05:28:00.000Z'), // 10:28 +05:00
              draftId: DRAFT_ID,
            },
          ]),
        },
        automationPolicy: {
          findUnique: jest.fn().mockResolvedValue({
            id: 'owner',
            setupCompleted: true,
            autoPublish: true,
            mode: 'AUTONOMOUS',
            officePaused: false,
            emergencyStop: false,
            setupBrandId: 'brand-1',
            setupChannels: ['telegram'],
            setupPublishTimes: ['10:28', '14:00', '20:00'],
            setupChannelSchedules: [
              { platform: 'telegram', times: ['10:28', '14:00', '20:00'], targetId: '@tech_tunez' },
            ],
          }),
        },
        brandOffice: {
          findUnique: jest.fn().mockResolvedValue({
            brandId: 'brand-1',
            channel: 'telegram',
            mode: 'AUTONOMOUS',
            paused: false,
          }),
        },
      };
      const actions = {
        executeOwner: jest.fn().mockResolvedValue({
          type: 'RESULT',
          reply: 'Rejalashtirilgan ishlar',
          data: {
            timezone: 'Asia/Tashkent',
            jobs: [
              { id: 'j1', task: 'setup-reserve:telegram:10:28', runAt: new Date('2026-12-19T04:28:00.000Z') }, // 09:28
              { id: 'j2', task: 'setup-reserve:telegram:14:00', runAt: new Date('2026-12-19T08:00:00.000Z') }, // 13:00
              { id: 'j3', task: 'setup-reserve:telegram:20:00', runAt: new Date('2026-12-19T14:00:00.000Z') }, // 19:00
            ],
            tasks: [],
          },
        }),
      };

      const service = new AtlasToolsService(db as never, actions as never, {} as never, {} as never);
      const outcome = await service.execute('list_schedules', { scope: 'today' }, 'req-tz', 'auto');

      expect(outcome.ok).toBe(true);
      const data = outcome.data as {
        timezone: string;
        publicationSlots: Array<{ localTime: string; platform: string; status: string }>;
        jobs: Array<{ runAtLocal: string; jobRole?: string; preparesForPublishTime?: string }>;
      };
      expect(data.timezone).toBe('Asia/Tashkent');
      expect(data.publicationSlots.map((s) => s.localTime)).toEqual(['10:28', '14:00', '20:00']);
      expect(data.jobs.map((j) => j.runAtLocal)).toEqual(['09:28', '13:00', '19:00']);
      expect(data.jobs.map((j) => j.preparesForPublishTime)).toEqual(['10:28', '14:00', '20:00']);
      expect(data.jobs.every((j) => j.jobRole === 'draft-preparation-60m-before-publish')).toBe(true);

      const serialized = JSON.parse(serializeAtlasModelData(outcome.data)) as {
        publicationSlots: Array<{ scheduledAt: string }>;
      };
      expect(serialized.publicationSlots.map((s) => s.scheduledAt)).toEqual([
        '2026-12-19 10:28 +05:00',
        '2026-12-19 14:00 +05:00',
        '2026-12-19 20:00 +05:00',
      ]);
    } finally {
      jest.useRealTimers();
      override.restore();
    }
  });
});
