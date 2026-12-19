jest.mock('../database/database.service', () => ({
  DatabaseService: class DatabaseService {},
}));
jest.mock('../publishing/publishing.service', () => ({
  PublishingService: class PublishingService {},
}));
jest.mock('../creative/draft-image.service', () => ({
  DraftImageService: class DraftImageService {},
}));

import { ServiceUnavailableException } from '@nestjs/common';
import { ScheduledPublicationService } from './scheduled-publication.service';
import { hasCriticalRisk, isTransientNetworkError } from '../publishing/draft-eligibility';
import { localTime } from '../atlas-command/owner-intent';

describe('ScheduledPublicationService (same-day catch-up)', () => {
  const prevScheduler = process.env.ENABLE_LOCAL_SCHEDULER;
  const prevAutonomous = process.env.ENABLE_AUTONOMOUS_PUBLISHING;

  beforeEach(() => {
    process.env.ENABLE_LOCAL_SCHEDULER = 'true';
    process.env.ENABLE_AUTONOMOUS_PUBLISHING = 'true';
  });

  afterAll(() => {
    if (prevScheduler === undefined) delete process.env.ENABLE_LOCAL_SCHEDULER;
    else process.env.ENABLE_LOCAL_SCHEDULER = prevScheduler;
    if (prevAutonomous === undefined) delete process.env.ENABLE_AUTONOMOUS_PUBLISHING;
    else process.env.ENABLE_AUTONOMOUS_PUBLISHING = prevAutonomous;
  });

  const basePolicy = {
    id: 'owner',
    revision: 3,
    setupCompleted: true,
    officePaused: false,
    emergencyStop: false,
    mode: 'AUTONOMOUS',
    autoPublish: true,
    setupBrandId: 'brand-1',
    setupChannels: ['telegram'],
    setupPublishTimes: ['11:00'],
    setupPrimaryTargetId: '-100123',
    setupChannelSchedules: null,
    setupAllowTextOnly: true,
  };

  const office = {
    brandId: 'brand-1',
    paused: false,
    mode: 'AUTONOMOUS',
    channel: 'telegram',
    freshnessDays: 7,
  };

  it('publishes a missed slot 4 hours later on the same day (no 60-minute cutoff)', async () => {
    const db = {
      automationPolicy: { findUnique: jest.fn().mockResolvedValue(basePolicy) },
      brandOffice: { findUnique: jest.fn().mockResolvedValue(office) },
      publication: { findFirst: jest.fn().mockResolvedValue(null) },
      scheduledPublicationSlot: {
        findMany: jest.fn().mockResolvedValue([]),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        update: jest.fn().mockResolvedValue({}),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'draft-1', revision: 2 }]),
      officeInboxItem: { upsert: jest.fn().mockResolvedValue({}) },
    };
    const publishing = {
      publishTelegram: jest.fn().mockResolvedValue({ status: 'PUBLISHED' }),
      publishInstagram: jest.fn(),
    };
    const service = new ScheduledPublicationService(db as never, publishing as never);

    // 4 hours after 11:00 on the same day
    await service.tick(localTime('2026-12-18', '15:00')!);
    expect(publishing.publishTelegram).toHaveBeenCalledWith('draft-1', 2, '-100123', 3);
    expect(db.scheduledPublicationSlot.update).toHaveBeenCalledWith({
      where: { id: 'brand-1:telegram:2026-12-18:11:00' },
      data: { status: 'PUBLISHED', draftId: 'draft-1' },
    });
  });

  it('enforces 20-minute spacing between two missed slots on the same platform', async () => {
    const twoSlotPolicy = { ...basePolicy, setupPublishTimes: ['09:00', '11:00'] };
    const db = {
      automationPolicy: { findUnique: jest.fn().mockResolvedValue(twoSlotPolicy) },
      brandOffice: { findUnique: jest.fn().mockResolvedValue(office) },
      publication: { findFirst: jest.fn().mockResolvedValue(null) },
      scheduledPublicationSlot: {
        findMany: jest.fn().mockResolvedValue([]),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        update: jest.fn().mockResolvedValue({}),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'draft-1', revision: 1 }]),
      officeInboxItem: { upsert: jest.fn().mockResolvedValue({}) },
    };
    const publishing = {
      publishTelegram: jest.fn().mockResolvedValue({ status: 'PUBLISHED' }),
      publishInstagram: jest.fn(),
    };
    const service = new ScheduledPublicationService(db as never, publishing as never);

    await service.tick(localTime('2026-12-18', '15:00')!);
    // Only the first missed slot publishes immediately; the second is deferred as WAITING.
    expect(publishing.publishTelegram).toHaveBeenCalledTimes(1);
    expect(db.scheduledPublicationSlot.update).toHaveBeenCalledWith({
      where: { id: 'brand-1:telegram:2026-12-18:09:00' },
      data: { status: 'PUBLISHED', draftId: 'draft-1' },
    });
    expect(db.scheduledPublicationSlot.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({
          id: 'brand-1:telegram:2026-12-18:11:00',
          status: 'WAITING',
        }),
      ],
      skipDuplicates: true,
    });
  });

  it('keeps the slot WAITING when a publish attempt fails due to transient network error', async () => {
    const db = {
      automationPolicy: { findUnique: jest.fn().mockResolvedValue(basePolicy) },
      brandOffice: { findUnique: jest.fn().mockResolvedValue(office) },
      publication: { findFirst: jest.fn().mockResolvedValue(null) },
      scheduledPublicationSlot: {
        findMany: jest.fn().mockResolvedValue([]),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        updateMany: jest.fn(),
        update: jest.fn().mockResolvedValue({}),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ id: 'draft-2', revision: 4 }]),
      officeInboxItem: { upsert: jest.fn().mockResolvedValue({}) },
    };
    const publishing = {
      publishTelegram: jest
        .fn()
        .mockRejectedValue(new ServiceUnavailableException('Telegram sendMessage failed: fetch failed (EAI_AGAIN)')),
      publishInstagram: jest.fn(),
    };
    const service = new ScheduledPublicationService(db as never, publishing as never);

    await service.tick(localTime('2026-12-18', '11:05')!);
    expect(db.scheduledPublicationSlot.update).toHaveBeenCalledWith({
      where: { id: 'brand-1:telegram:2026-12-18:11:00' },
      data: { status: 'WAITING', draftId: undefined },
    });
    expect(db.officeInboxItem.upsert).not.toHaveBeenCalled();
  });

  it('marks previous-day WAITING slots as SKIPPED on the next day without publishing them', async () => {
    const db = {
      automationPolicy: { findUnique: jest.fn().mockResolvedValue(basePolicy) },
      brandOffice: { findUnique: jest.fn().mockResolvedValue(office) },
      publication: { findFirst: jest.fn().mockResolvedValue(null) },
      scheduledPublicationSlot: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'brand-1:telegram:2026-12-18:11:00', platform: 'telegram' },
        ]),
        createMany: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn(),
      },
      $queryRaw: jest.fn(),
      officeInboxItem: { upsert: jest.fn().mockResolvedValue({}) },
    };
    const publishing = { publishTelegram: jest.fn(), publishInstagram: jest.fn() };
    const service = new ScheduledPublicationService(db as never, publishing as never);

    await service.tick(localTime('2026-12-19', '00:10')!);
    expect(db.scheduledPublicationSlot.updateMany).toHaveBeenCalledWith({
      where: { id: 'brand-1:telegram:2026-12-18:11:00', status: 'WAITING' },
      data: { status: 'SKIPPED' },
    });
    expect(publishing.publishTelegram).not.toHaveBeenCalled();
  });

  it('classifies critical risks and transient network errors accurately', () => {
    expect(hasCriticalRisk([])).toBe(false);
    expect(hasCriticalRisk(['Minor timing nuance'])).toBe(false);
    expect(hasCriticalRisk(['High-risk copyright claim'])).toBe(true);
    expect(isTransientNetworkError(new Error('getaddrinfo EAI_AGAIN api.telegram.org'))).toBe(true);
    expect(isTransientNetworkError(new Error('connect ETIMEDOUT'))).toBe(true);
    expect(isTransientNetworkError(new ServiceUnavailableException('Telegram request failed'))).toBe(true);
    expect(isTransientNetworkError(new ServiceUnavailableException('Telegram is not configured'))).toBe(false);
    expect(isTransientNetworkError(new Error('Telegram permission unavailable'))).toBe(false);
  });

  it('auto-attaches real_first media before publishing a scheduled Telegram draft without media (unless text-only) and honors pinned drafts', async () => {
    const db = {
      automationPolicy: { findUnique: jest.fn().mockResolvedValue(basePolicy) },
      brandOffice: { findUnique: jest.fn().mockResolvedValue(office) },
      publication: { findFirst: jest.fn().mockResolvedValue(null) },
      scheduledPublicationSlot: {
        findMany: jest.fn().mockResolvedValue([]),
        findUnique: jest.fn().mockResolvedValue({ draftId: 'pinned-draft-1' }),
        createMany: jest.fn().mockResolvedValue({ count: 1 }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        update: jest.fn().mockResolvedValue({}),
      },
      contentDraft: {
        findUnique: jest
          .fn()
          .mockResolvedValueOnce({
            id: 'pinned-draft-1',
            revision: 2,
            platform: 'telegram',
            automaticHold: false,
            activeImageId: null,
            image: null,
            publishingTextOnly: false,
            publishingTaskId: null,
          })
          .mockResolvedValueOnce({ revision: 3 }),
      },
      $queryRaw: jest.fn(),
      officeInboxItem: { upsert: jest.fn().mockResolvedValue({}) },
    };
    const publishing = {
      publishTelegram: jest.fn().mockResolvedValue({ status: 'PUBLISHED' }),
      publishInstagram: jest.fn(),
    };
    const draftImages = {
      prepareRealFirst: jest.fn().mockResolvedValue({ usedFallbackAi: false, sourceBadge: 'Wikimedia' }),
    };
    const service = new ScheduledPublicationService(db as never, publishing as never, draftImages as never);

    await service.tick(localTime('2026-12-19', '11:05')!);
    expect(db.$queryRaw).not.toHaveBeenCalled();
    expect(draftImages.prepareRealFirst).toHaveBeenCalledWith('pinned-draft-1');
    expect(publishing.publishTelegram).toHaveBeenCalledWith('pinned-draft-1', 3, '-100123', 3);
  });
});
