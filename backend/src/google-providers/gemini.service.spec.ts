import { createHash } from 'node:crypto';
jest.mock('../database/database.service', () => ({
  DatabaseService: class DatabaseService {},
}));

import { GeminiService } from './gemini.service';
import type { ModelQuotaService } from './model-quota.service';
import type { TaskModelSettingsService } from '../model-router/task-model-settings.service';

describe('Gemini free-tier adapter', () => {
  const env = process.env;
  const request = {
    messages: [{ role: 'user' as const, content: 'Offline prompt' }],
    maxOutputTokens: 50,
    preference: 'gemini' as const,
  };
  const reserve = jest.fn().mockResolvedValue(true);
  const cooldown = jest.fn().mockResolvedValue(undefined);
  const quota = { reserve, cooldown, isCoolingDown: jest.fn().mockResolvedValue(false) } as unknown as ModelQuotaService;
  const taskSettings = { get: jest.fn().mockResolvedValue(null) } as unknown as TaskModelSettingsService;

  beforeEach(() => {
    process.env = {
      ...env,
      ENABLE_GEMINI_INFERENCE: 'true',
      GEMINI_FREE_TIER_CONFIRMED: 'true',
      GEMINI_API_KEY: 'offline-key',
      GEMINI_FREE_KEY_SHA256: createHash('sha256')
        .update('offline-key')
        .digest('hex'),
      GEMINI_MODEL: 'models/gemini-fixture',
    };
  });

  afterEach(() => {
    process.env = env;
    jest.restoreAllMocks();
  });

  it('blocks inference when the confirmed key changes', async () => {
    const fetchMock = jest.spyOn(global, 'fetch');
    process.env.GEMINI_API_KEY = 'different-key';
    await expect(new GeminiService(quota, taskSettings).generate(request)).resolves.toEqual({
      status: 'unavailable',
    });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each(['countTokens', 'generateContent'])('cools only the rate-limited model at %s and uses the next route', async (stage) => {
    process.env.GEMINI_MODEL = 'models/gemini-3.1-flash-lite';
    process.env.GEMINI_FREE_MODELS = 'models/gemini-3.5-flash-lite';
    const service = new GeminiService(quota, taskSettings);
    jest.spyOn(service, 'listModels').mockResolvedValue([
      { id: process.env.GEMINI_MODEL, name: 'Gemini 3.1 Flash Lite' },
      { id: process.env.GEMINI_FREE_MODELS, name: 'Gemini 3.5 Flash Lite' },
    ]);
    const fetchMock = jest.spyOn(global, 'fetch').mockImplementation(async (url) => {
      const path = String(url);
      if (path.endsWith('gemini-3.1-flash-lite:' + stage)) {
        return new Response(null, { status: 429, headers: { 'retry-after': '42' } });
      }
      return path.endsWith(':countTokens')
        ? Response.json({ totalTokens: 7 })
        : Response.json({ candidates: [{ content: { parts: [{ text: 'Fallback' }] } }] });
    });
    await expect(service.generate({ ...request, task: 'chat' })).resolves.toMatchObject({
      status: 'success', model: 'models/gemini-3.5-flash-lite',
    });
    expect(cooldown).toHaveBeenLastCalledWith('flash31', '42');
    expect(fetchMock).toHaveBeenLastCalledWith(
      expect.stringContaining('gemini-3.5-flash-lite:generateContent'), expect.anything(),
    );
  });

  it('discovers the confirmed model and calls the public API', async () => {
    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce(Response.json({ nextPageToken: 'second' }))
      .mockResolvedValueOnce(
        Response.json({
          models: [
            {
              name: 'models/gemini-fixture',
              displayName: 'Gemini 3.5 Flash Lite',
              supportedGenerationMethods: ['generateContent'],
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ totalTokens: 7 }),
      )
      .mockResolvedValueOnce(
        Response.json({
          candidates: [
            { content: { parts: [{ text: 'Mocked Gemini reply' }] } },
          ],
        }),
      );
    await expect(new GeminiService(quota, taskSettings).generate(request)).resolves.toMatchObject({
      status: 'success',
      model: 'models/gemini-fixture',
      text: 'Mocked Gemini reply',
      inputTokens: 7,
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
    expect(reserve).toHaveBeenCalledWith('flash35', 7);
    expect(fetchMock).toHaveBeenLastCalledWith(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-fixture:generateContent',
      expect.objectContaining({ method: 'POST', redirect: 'error' }),
    );
  });
});
