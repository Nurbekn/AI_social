jest.mock('../database/database.service', () => ({ DatabaseService: class {} }));
jest.mock('./telegram.service', () => ({ TelegramService: class {} }));
jest.mock('./instagram.service', () => ({ InstagramService: class {} }));
jest.mock('./autonomy.service', () => ({ AutonomyService: class {} }));
jest.mock('../audit/audit.service', () => ({ AuditService: class {} }));
jest.mock('./publication-media.service', () => ({ PublicationMediaService: class {} }));

import { PublishingService } from './publishing.service';

describe('PublishingService.claim daily publication limit', () => {
  const basePolicy = {
    id: 'owner',
    revision: 3,
    mode: 'AUTONOMOUS',
    autoPublish: true,
    dailyPostLimit: 2,
    emergencyStop: false,
    officePaused: false,
    setupCompleted: true,
    setupBrandId: 'brand-1',
    setupChannels: ['telegram'],
    setupAllowTextOnly: true,
  };

  function setup(count = 0) {
    const policy = { ...basePolicy, setupChannelSchedules: [] as { platform: string; targetId: string; times: string[] }[] };
    const tx = {
      publication: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({ id: 'pub-1', status: 'PENDING' }),
        update: jest.fn(),
      },
      publicationAttempt: {
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve({ id: 'att-1', ...data }),
        ),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      $queryRaw: jest.fn<Promise<{ count: number }[]>, unknown[]>().mockResolvedValue([{ count }]),
    };
    const db = {
      $transaction: jest.fn().mockImplementation((fn: (client: typeof tx) => unknown) => fn(tx)),
    };
    const autonomy = { getPolicy: jest.fn().mockResolvedValue(policy) };
    const audit = { record: jest.fn().mockResolvedValue({}) };
    const service = new PublishingService(
      db as never,
      {} as never,
      {} as never,
      autonomy as never,
      audit as never,
      {} as never,
    );
    const authorize = jest.spyOn(service as never, 'authorize' as never);
    const recoverExpired = jest.spyOn(service as never, 'recoverExpired' as never).mockResolvedValue(undefined as never);
    return { service, tx, audit, policy, authorize, recoverExpired };
  }

  const telegramIntent = {
    platform: 'telegram', draftId: 'draft-1', draftRevision: 1, targetId: '-100123', policyRevision: 3,
  };

  const claim = (service: PublishingService, intent: unknown) =>
    (service as unknown as { claim: (value: unknown) => Promise<unknown> }).claim(intent);

  it('allows unlimited daily Telegram and Instagram autonomous posts without hitting a daily limit', async () => {
    const { service, policy, authorize, tx } = setup(25);
    policy.dailyPostLimit = 1;
    authorize.mockResolvedValue({
      policy, brand: { brandId: 'brand-1', dailyPostLimit: 1, timezone: 'Asia/Tashkent' },
    } as never);

    await expect(claim(service, telegramIntent)).resolves.toMatchObject({ attempt: { autonomous: true } });
    await expect(
      claim(service, { ...telegramIntent, platform: 'instagram', targetId: 'ig-acc-1' }),
    ).resolves.toMatchObject({ attempt: { autonomous: true } });
    expect(tx.$queryRaw).not.toHaveBeenCalled();
    expect(tx.publicationAttempt.create).toHaveBeenCalledTimes(2);
  });

  it('still enforces a lower brand limit on non-Telegram/Instagram platforms without extra configured slots', async () => {
    const { service, policy, authorize, tx } = setup(1);
    authorize.mockResolvedValue({ policy, brand: { brandId: 'brand-1', dailyPostLimit: 1 } } as never);
    await expect(claim(service, { ...telegramIntent, platform: 'linkedin' })).rejects.toThrow('Daily publication limit reached');
    expect(tx.publicationAttempt.create).not.toHaveBeenCalled();
  });

  it('allows explicit owner-initiated publish past dailyPostLimit and records owner audit', async () => {
    const { service, policy, authorize, tx, audit } = setup(10);
    authorize.mockResolvedValue({ policy, allowTextOnlyFallback: false } as never);

    const claimed = await (service as unknown as { claim: (intent: unknown) => Promise<{ attempt: { autonomous: boolean } }> }).claim({
      platform: 'telegram',
      draftId: 'draft-1',
      draftRevision: 1,
      targetId: '-100123',
      ownerAtlas: true,
    });
    expect(claimed.attempt.autonomous).toBe(false);
    expect(tx.$queryRaw).not.toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ actor: 'owner', action: 'publishing.attempt.claimed' }),
    );
  });
});
