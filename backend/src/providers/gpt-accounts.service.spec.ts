import { ConflictException, ForbiddenException } from '@nestjs/common';
import { GptAccountsService } from './gpt-accounts.service';

describe('GptAccountsService', () => {
  const firstId = '550e8400-e29b-41d4-a716-446655440000';
  const secondId = '550e8400-e29b-41d4-a716-446655440001';

  function setup() {
    let activeId = firstId;
    let persisted: string | null = null;
    const db = {
      modelRoutingPolicy: {
        findUnique: jest.fn(() => Promise.resolve({ gptConfirmedProfileId: persisted })),
        upsert: jest.fn(({ update }: { update: { gptConfirmedProfileId: string | null } }) => {
          persisted = update.gptConfirmedProfileId;
          return Promise.resolve({ id: 'owner', gptConfirmedProfileId: persisted });
        }),
      },
    };
    const currentSession = () => ({
      status: 'connected',
      sharing: true,
      profileId: activeId,
      profileLabel: activeId === firstId ? 'Personal' : 'Work',
      identity: { email: 'owner@example.test' },
    });
    const client = {
      getSession: jest.fn(() => Promise.resolve(currentSession())),
      listProfiles: jest.fn(() =>
        Promise.resolve([
          {
            id: firstId,
            label: 'Personal',
            status: 'connected',
            sharing: true,
          },
          { id: secondId, label: 'Work', status: 'connected', sharing: true },
        ]),
      ),
      selectProfile: jest.fn((id: string) => {
        activeId = id;
        return Promise.resolve(currentSession());
      }),
      disconnect: jest.fn(() => Promise.resolve()),
      signIn: jest.fn(),
      listModels: jest.fn(() => Promise.resolve([])),
      streamResponse: jest.fn(),
    };
    const service = new GptAccountsService(db as never);
    Object.assign(service, { client });
    return { service, client };
  }

  it('blocks inference until the selected profile is confirmed', async () => {
    const { service } = setup();
    await expect(
      service.withInference(() => Promise.resolve('reply')),
    ).rejects.toBeInstanceOf(ForbiddenException);
    const confirmed = await service.confirmUsage();
    expect(confirmed.usageConfirmed).toBe(true);
    await expect(
      service.withInference(() => Promise.resolve('reply')),
    ).resolves.toBe('reply');
  });

  it('blocks account switching while inference is active', async () => {
    const { service, client } = setup();
    await service.confirmUsage();
    let release!: (value: string) => void;
    const response = new Promise<string>((resolve) => {
      release = resolve;
    });
    const inference = service.withInference(() => response);
    await expect(service.selectProfile(secondId)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(client.selectProfile).not.toHaveBeenCalled();
    release('done');
    await expect(inference).resolves.toBe('done');
  });

  it('clears usage confirmation when the owner selects another profile', async () => {
    const { service } = setup();
    await service.confirmUsage();
    const selected = await service.selectProfile(secondId);
    expect(selected.usageConfirmed).toBe(false);
    await expect(
      service.withInference(() => Promise.resolve('reply')),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('returns only safe status and profile fields', async () => {
    const { service } = setup();
    const status = await service.getStatus();
    const profiles = await service.listProfiles();
    expect(status).toEqual({
      status: 'connected',
      sharing: true,
      profileId: firstId,
      profileLabel: 'Personal',
      name: null,
      email: 'owner@example.test',
      usageConfirmed: false,
    });
    expect(profiles).toHaveLength(2);
    expect(JSON.stringify({ status, profiles })).not.toMatch(
      /accessToken|refreshToken/,
    );
  });
});
