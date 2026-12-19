jest.mock('../database/database.service', () => ({
  DatabaseService: class DatabaseService {},
}));
jest.mock('../context/context.service', () => ({
  ContextService: class ContextService {},
}));
jest.mock('../atlas-command/atlas-command.service', () => ({
  AtlasCommandService: class AtlasCommandService {},
}));
jest.mock('../content/content.service', () => ({
  ContentService: class ContentService {},
}));
jest.mock('../creative/draft-image.service', () => ({
  DraftImageService: class DraftImageService {},
}));
jest.mock('../publishing/publishing.service', () => ({
  PublishingService: class PublishingService {},
}));

import { AtlasService, type AtlasStreamEvent } from './atlas.service';
import { ATLAS_ID } from './atlas.identity';
import { serializeAtlasModelData } from './atlas-tools';

describe('Atlas model timestamps', () => {
  it.each([
    [undefined, '2026-12-18 14:18 +05:00'],
    ['America/New_York', '2026-12-18 04:18 -05:00'],
    ['UTC', '2026-12-18 09:18 +00:00'],
  ])('uses the owner timezone %s for nested dates and ISO timestamp fields', (timezone, expected) => {
    const env = { ...process.env };
    if (timezone) env.OWNER_TIMEZONE = timezone;
    else delete env.OWNER_TIMEZONE;
    const override = jest.replaceProperty(process, 'env', env);
    const iso = '2026-12-18T09:18:00.000Z';
    const record = {
      publishedAt: new Date(iso),
      scheduledAt: iso,
      history: [{ createdAt: iso, updatedAt: new Date(iso), runAt: '2026-12-18T14:18:00+05:00' }],
      nextRunAt: null,
      text: iso,
    };
    try {
      expect(JSON.parse(serializeAtlasModelData(record))).toEqual({
        publishedAt: expected,
        scheduledAt: expected,
        history: [{ createdAt: expected, updatedAt: expected, runAt: expected }],
        nextRunAt: null,
        text: iso,
      });
      expect(record.publishedAt.toISOString()).toBe(iso);
      expect(record.scheduledAt).toBe(iso);
    } finally {
      override.restore();
    }
  });
});

describe('AtlasService (single-pass tool loop & locks)', () => {
  function makeDb() {
    return {
      atlasTurn: {
        findUnique: jest.fn().mockResolvedValue(null),
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue({}),
        update: jest.fn().mockResolvedValue({}),
      },
      agent: {
        upsert: jest.fn().mockResolvedValue({}),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          id: ATLAS_ID,
          systemPrompt: 'You are Atlas',
          model: 'AUTO',
        }),
      },
      conversation: {
        upsert: jest.fn().mockResolvedValue({ id: 'conv-1', agentId: ATLAS_ID }),
        update: jest.fn().mockResolvedValue({}),
      },
      automationPolicy: { findUnique: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn((fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          agent: { upsert: jest.fn().mockResolvedValue({}) },
          conversation: {
            upsert: jest.fn().mockResolvedValue({ id: 'conv-1', agentId: ATLAS_ID }),
            update: jest.fn().mockResolvedValue({}),
          },
          atlasTurn: {
            create: jest.fn().mockResolvedValue({}),
            update: jest.fn().mockResolvedValue({}),
          },
        }),
      ),
    };
  }

  it('executes a tool call and emits live SSE events before returning the grounded reply', async () => {
    const db = makeDb();
    const router = {
      generate: jest.fn()
        .mockResolvedValueOnce({
          status: 'success',
          provider: 'gemini',
          model: 'gemini-test',
          text: JSON.stringify({
            type: 'tool_call',
            tool: 'list_drafts',
            args: { limit: 3 },
            status: 'Qoralamalar tekshirilmoqda...',
          }),
        })
        .mockResolvedValueOnce({
          status: 'success',
          provider: 'gemini',
          model: 'gemini-test',
          text: JSON.stringify({
            type: 'reply',
            reply: 'Hozir 1 ta Telegram qoralamasi bor.',
          }),
        }),
    };
    const context = { build: jest.fn().mockResolvedValue(null) };
    const actions = { executeOwner: jest.fn().mockResolvedValue(null) };
    const tools = {
      execute: jest.fn().mockResolvedValue({
        ok: true,
        summary: '1 ta qoralama topildi.',
        data: [{ id: 'd1', topic: 'AI News' }],
        execution: { type: 'RESULT', data: [{ id: 'd1', topic: 'AI News' }] },
      }),
    };

    const service = new AtlasService(
      db as never,
      router as never,
      context as never,
      actions as never,
      tools as never,
    );
    const events: AtlasStreamEvent[] = [];
    await service.stream(
      { conversationId: 'conv-1', requestId: 'req-1', message: 'qoralamalar bormi?', model: 'auto' },
      (ev) => events.push(ev),
    );
    service.onModuleDestroy();

    expect(tools.execute).toHaveBeenCalledWith('list_drafts', { limit: 3 }, 'req-1:t1', 'auto');
    expect(db.atlasTurn.findMany).toHaveBeenCalledWith(expect.objectContaining({ take: 16 }));
    expect(events.map((e) => e.type)).toEqual([
      'thinking',
      'tool_call',
      'tool_result',
      'delta',
      'done',
    ]);
  });

  it('uses per-conversation locks so two different conversations can run concurrently', async () => {
    const db = makeDb();
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => { releaseFirst = resolve; });
    const actions = {
      executeOwner: jest.fn(async (msg: string) => {
        if (msg === 'first') await firstGate;
        return { type: 'RESULT', reply: `ok:${msg}` };
      }),
    };
    const service = new AtlasService(
      db as never,
      { generate: jest.fn() } as never,
      { build: jest.fn() } as never,
      actions as never,
      { execute: jest.fn() } as never,
    );

    const p1 = service.plan({ conversationId: 'conv-1', requestId: 'r1', message: 'first', model: 'auto' });
    // Different conversation should NOT throw ConflictException while conv-1 is locked
    const res2 = await service.plan({ conversationId: 'conv-2', requestId: 'r2', message: 'second', model: 'auto' });
    expect(res2.reply).toBe('ok:second');

    // Same conversation conv-1 MUST throw ConflictException
    await expect(
      service.plan({ conversationId: 'conv-1', requestId: 'r3', message: 'third', model: 'auto' }),
    ).rejects.toThrow('already processing');

    releaseFirst();
    await expect(p1).resolves.toMatchObject({ reply: 'ok:first' });
    service.onModuleDestroy();
  });

  it('executes a JSON array of 3 tool_call objects and returns synthesized natural-language reply', async () => {
    const db = makeDb();
    const router = {
      generate: jest.fn()
        .mockResolvedValueOnce({
          status: 'success',
          provider: 'gemini',
          model: 'gemini-test',
          text: JSON.stringify([
            { type: 'tool_call', tool: 'list_drafts', args: {} },
            { type: 'tool_call', tool: 'list_schedules', args: { scope: 'today' } },
            { type: 'tool_call', tool: 'publishing_diagnostics', args: {} },
          ]),
        })
        .mockResolvedValueOnce({
          status: 'success',
          provider: 'gemini',
          model: 'gemini-test',
          text: JSON.stringify({
            type: 'reply',
            reply: 'Hozir 2 ta qoralama, 1 ta bugungi jadval bor va nashr tayyor.',
          }),
        }),
    };
    const tools = {
      execute: jest.fn().mockImplementation(async (tool: string) => ({
        ok: true,
        summary: `${tool} ok`,
        data: { tool },
      })),
    };
    const service = new AtlasService(
      db as never,
      router as never,
      { build: jest.fn().mockResolvedValue(null) } as never,
      { executeOwner: jest.fn().mockResolvedValue(null) } as never,
      tools as never,
    );
    const events: AtlasStreamEvent[] = [];
    await service.stream(
      { conversationId: 'conv-arr', requestId: 'req-arr', message: 'hammasini tekshir', model: 'auto' },
      (ev) => events.push(ev),
    );
    service.onModuleDestroy();

    expect(tools.execute).toHaveBeenCalledTimes(3);
    expect(tools.execute).toHaveBeenNthCalledWith(1, 'list_drafts', {}, 'req-arr:t1:1', 'auto');
    expect(tools.execute).toHaveBeenNthCalledWith(2, 'list_schedules', { scope: 'today' }, 'req-arr:t1:2', 'auto');
    expect(tools.execute).toHaveBeenNthCalledWith(3, 'publishing_diagnostics', {}, 'req-arr:t1:3', 'auto');
    const done = events.find((e) => e.type === 'done');
    expect(done?.type === 'done' && done.result.reply).toBe(
      'Hozir 2 ta qoralama, 1 ta bugungi jadval bor va nashr tayyor.',
    );
    expect(done?.type === 'done' && done.result.reply).not.toContain('tool_call');
  });

  it('never leaks raw malformed tool_call JSON into the final assistant message', async () => {
    const db = makeDb();
    const router = {
      generate: jest.fn()
        .mockResolvedValueOnce({
          status: 'success',
          provider: 'gemini',
          model: 'gemini-test',
          text: '```json\n[{"type": "tool_call", "tool": "list_drafts", broken...\n```',
        })
        .mockResolvedValueOnce({
          status: 'success',
          provider: 'gemini',
          model: 'gemini-test',
          text: 'Hozir ma’lumotlarni tekshirishda kichik xatolik bo‘ldi, qayta urinib ko‘ring.',
        }),
    };
    const service = new AtlasService(
      db as never,
      router as never,
      { build: jest.fn().mockResolvedValue(null) } as never,
      { executeOwner: jest.fn().mockResolvedValue(null) } as never,
      { execute: jest.fn() } as never,
    );
    const result = await service.plan({
      conversationId: 'conv-bad',
      requestId: 'req-bad',
      message: 'qoralamalar',
      model: 'auto',
    });
    service.onModuleDestroy();

    expect(result.reply).not.toMatch(/"type"\s*:\s*"tool_call"/i);
    expect(result.reply).toContain('xatolik');
  });
});
