jest.mock('../database/database.service', () => ({
  DatabaseService: class DatabaseService {},
}));

import { ModelRouterService } from './model-router.service';
import { QuotaGuardianService } from './quota-guardian.service';
import type { DatabaseService } from '../database/database.service';
import type { ModelRequest, ProviderRegistration } from './provider.types';

describe('ModelRouterService', () => {
  const guardian = () =>
    new QuotaGuardianService({
      $executeRaw: jest.fn().mockResolvedValue(1),
    } as unknown as DatabaseService);

  const request: ModelRequest = {
    preference: 'auto',
    messages: [{ role: 'user', content: 'Salom' }],
    maxOutputTokens: 500,
  };

  function provider(
    name: 'gemini' | 'gpt',
    generate: ProviderRegistration['adapter']['generate'],
    overrides: Partial<ProviderRegistration> = {},
  ): ProviderRegistration {
    return {
      enabled: true,
      funding: 'free',
      fundingVerified: true,
      maxRequestsPerHour: 10,
      adapter: { name, generate },
      ...overrides,
    };
  }

  it('defers when no providers exist', async () => {
    const router = new ModelRouterService([], guardian());
    await expect(router.generate(request)).resolves.toEqual({
      status: 'deferred',
      reason: 'NO_ELIGIBLE_PROVIDER',
    });
  });

  it('never uses paid providers', async () => {
    const generate = jest.fn();
    const router = new ModelRouterService(
      [provider('gpt', generate, { funding: 'paid' })],
      guardian(),
    );
    await expect(router.generate(request)).resolves.toMatchObject({
      status: 'deferred',
    });
    expect(generate).not.toHaveBeenCalled();
  });

  it('never calls a provider with unknown funding or eligibility', async () => {
    const generate = jest.fn();
    const router = new ModelRouterService(
      [
        provider('gemini', generate, { funding: 'unknown' }),
        provider('gpt', generate, { fundingVerified: false }),
      ],
      guardian(),
    );
    await expect(router.generate(request)).resolves.toMatchObject({
      status: 'deferred',
    });
    expect(generate).not.toHaveBeenCalled();
  });

  it('protects the owner reserve using fresh provider quota', async () => {
    const generate = jest.fn();
    const route = provider('gpt', generate);
    route.adapter.readQuota = () =>
      Promise.resolve([
        {
          remainingPercent: 51,
          requestPercent: 2,
          resetAt: Date.now() + 60000,
        },
      ]);
    const router = new ModelRouterService([route], guardian());
    await expect(router.generate(request)).resolves.toMatchObject({
      status: 'deferred',
    });
    expect(generate).not.toHaveBeenCalled();
  });

  it('tries Gemini first and falls back to GPT after quota exhaustion', async () => {
    const gemini = jest.fn().mockResolvedValue({ status: 'quota_exceeded' });
    const gpt = jest.fn().mockResolvedValue({
      status: 'success',
      text: 'Salom',
      model: 'gpt-test',
    });
    const router = new ModelRouterService(
      [provider('gpt', gpt), provider('gemini', gemini)],
      guardian(),
    );
    await expect(router.generate(request)).resolves.toMatchObject({
      status: 'success',
      provider: 'gpt',
      text: 'Salom',
    });
    expect(gemini).toHaveBeenCalledTimes(1);
    expect(gpt).toHaveBeenCalledTimes(1);
  });

  it('keeps explicit provider selection strict', async () => {
    const gemini = jest.fn().mockResolvedValue({ status: 'unavailable' });
    const gpt = jest.fn().mockResolvedValue({
      status: 'success',
      text: 'Fallback',
      model: 'gpt-test',
    });
    const router = new ModelRouterService(
      [provider('gemini', gemini), provider('gpt', gpt)],
      guardian(),
    );
    await expect(
      router.generate({ ...request, preference: 'gemini' }),
    ).resolves.toMatchObject({
      status: 'deferred',
    });
    expect(gpt).not.toHaveBeenCalled();
  });

  it('falls back to the next eligible provider when a provider throws unexpectedly', async () => {
    const gemini = jest.fn().mockRejectedValue(new Error('network timeout'));
    const gpt = jest.fn().mockResolvedValue({
      status: 'success',
      text: 'Recovered',
      model: 'gpt-test',
    });
    const router = new ModelRouterService(
      [provider('gemini', gemini), provider('gpt', gpt)],
      guardian(),
    );
    await expect(router.generate(request)).resolves.toMatchObject({
      status: 'success',
      provider: 'gpt',
      text: 'Recovered',
    });
    expect(gemini).toHaveBeenCalledTimes(1);
    expect(gpt).toHaveBeenCalledTimes(1);
  });

  it('defers with PROVIDER_UNAVAILABLE when all eligible providers throw', async () => {
    const gemini = jest.fn().mockRejectedValue(new Error('503 upstream'));
    const gpt = jest.fn().mockRejectedValue(new Error('socket hang up'));
    const router = new ModelRouterService(
      [provider('gemini', gemini), provider('gpt', gpt)],
      guardian(),
    );
    await expect(router.generate(request)).resolves.toEqual({
      status: 'deferred',
      reason: 'PROVIDER_UNAVAILABLE',
    });
  });
});
