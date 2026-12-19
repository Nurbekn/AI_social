jest.mock('../database/database.service', () => ({ DatabaseService: class DatabaseService {} }));

import { TelegramCommunityService } from './telegram-community.service';

describe('TelegramCommunityService owner menu fallback', () => {
  it('polls and answers the owner menu while community replies are disabled', async () => {
    const previousOwner = process.env.TELEGRAM_OWNER_CHAT_ID;
    process.env.TELEGRAM_OWNER_CHAT_ID = '123456';
    const db = {
      automationPolicy: { findUnique: jest.fn().mockResolvedValue({ setupCompleted: true, emergencyStop: false }) },
      telegramCommunityConfig: {
        upsert: jest.fn().mockResolvedValue({ enabled: false, brandId: null, revision: 1 }),
      },
    };
    const telegram = {
      getUpdates: jest.fn().mockResolvedValue([{
        update_id: 8,
        message: {
          message_id: 42,
          text: '/menu',
          chat: { id: 123456, type: 'private' },
          from: { id: 123456, is_bot: false },
        },
      }]),
      replyToMessage: jest.fn().mockResolvedValue({}),
    };
    const service = new TelegramCommunityService(db as never, telegram as never, {} as never, {} as never);
    try {
      await (service as unknown as { tick: () => Promise<void> }).tick();
      expect(telegram.getUpdates).toHaveBeenCalledWith(undefined, 20);
      expect(telegram.replyToMessage).toHaveBeenCalledWith(
        '123456',
        42,
        expect.stringContaining('AI OS boti faol.'),
        [['🔄 Ulanishni tekshirish', 'ℹ️ Setup holati']],
      );
    } finally {
      service.onModuleDestroy();
      if (previousOwner === undefined) delete process.env.TELEGRAM_OWNER_CHAT_ID;
      else process.env.TELEGRAM_OWNER_CHAT_ID = previousOwner;
    }
  });

  it('calls deleteWebhook(false) once on application bootstrap before polling', async () => {
    const db = {
      telegramCommunityMessage: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const telegram = {
      deleteWebhook: jest.fn().mockResolvedValue(true),
    };
    const service = new TelegramCommunityService(db as never, telegram as never, {} as never, {} as never);
    try {
      await service.onApplicationBootstrap();
      expect(telegram.deleteWebhook).toHaveBeenCalledWith(false);
    } finally {
      service.onModuleDestroy();
    }
  });

  it('allows enabling privateDM without a linked discussion group or channel target', async () => {
    const db = {
      brandProfile: { findUnique: jest.fn().mockResolvedValue({ id: 'brand-1', name: 'Test' }) },
      telegramCommunityConfig: {
        upsert: jest.fn().mockResolvedValue({ id: 'owner' }),
        update: jest.fn().mockResolvedValue({ id: 'owner', enabled: false, privateDM: true, brandId: 'brand-1' }),
      },
    };
    const telegram = {
      getBotIdentity: jest.fn().mockResolvedValue({ username: 'test_bot' }),
      status: jest.fn(),
    };
    const service = new TelegramCommunityService(db as never, telegram as never, {} as never, {} as never);
    const updated = await service.update(false, true, 'brand-1');
    expect(telegram.getBotIdentity).toHaveBeenCalledTimes(1);
    expect(telegram.status).not.toHaveBeenCalled();
    expect(updated.privateDM).toBe(true);
    expect(updated.enabled).toBe(false);
  });

  it('rejects enabling discussion group auto-reply when no discussion group is linked', async () => {
    const db = {
      brandProfile: { findUnique: jest.fn().mockResolvedValue({ id: 'brand-1', name: 'Test' }) },
    };
    const telegram = {
      status: jest.fn().mockResolvedValue({ linkedDiscussion: null }),
    };
    const service = new TelegramCommunityService(db as never, telegram as never, {} as never, {} as never);
    await expect(service.update(true, true, 'brand-1')).rejects.toThrow('No discussion group configured');
  });

  it('preserves the real Telegram API error message in lastError', async () => {
    const db = {
      automationPolicy: { findUnique: jest.fn().mockResolvedValue({ setupCompleted: true, emergencyStop: false, officePaused: false }) },
      brandOffice: { findUnique: jest.fn().mockResolvedValue({ paused: false }) },
      telegramCommunityConfig: {
        upsert: jest.fn().mockResolvedValue({ enabled: false, privateDM: true, brandId: 'brand-1', revision: 1, since: new Date(0) }),
      },
      brandProfile: { findMany: jest.fn().mockResolvedValue([]) },
      telegramCommunityMessage: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const telegram = {
      getUpdates: jest.fn().mockRejectedValue(new Error('Telegram getUpdates failed (409: Conflict: terminated by other getUpdates request)')),
    };
    const service = new TelegramCommunityService(db as never, telegram as never, {} as never, {} as never);
    try {
      await (service as unknown as { tick: () => Promise<void> }).tick();
      const state = await service.settings();
      expect(state.lastError).toContain('409: Conflict');
    } finally {
      service.onModuleDestroy();
    }
  });

  it('persists business_connection ID, owner ID, and canReply during tick', async () => {
    const prevOwner = process.env.TELEGRAM_OWNER_CHAT_ID;
    process.env.TELEGRAM_OWNER_CHAT_ID = '777';
    const baseConfig = {
      id: 'owner',
      enabled: false,
      privateDM: false,
      secretaryMode: true,
      businessConnectionId: null,
      businessOwnerId: null,
      businessCanReply: false,
      brandId: 'brand-1',
      revision: 1,
      since: new Date(0),
    };
    const db = {
      automationPolicy: { findUnique: jest.fn().mockResolvedValue({ setupCompleted: true, emergencyStop: false, officePaused: false }) },
      brandOffice: { findUnique: jest.fn().mockResolvedValue({ paused: false }) },
      telegramCommunityConfig: {
        upsert: jest.fn().mockResolvedValue(baseConfig),
        update: jest.fn().mockResolvedValue({
          ...baseConfig,
          businessConnectionId: 'bc-123',
          businessOwnerId: '777',
          businessCanReply: true,
        }),
      },
      telegramCommunityMessage: {
        count: jest.fn().mockResolvedValue(0),
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };
    const telegram = {
      getUpdates: jest.fn().mockResolvedValue([{
        update_id: 20,
        business_connection: {
          id: 'bc-123',
          user: { id: 777, username: 'owner' },
          user_chat_id: 777,
          date: Math.floor(Date.now() / 1000),
          rights: { can_reply: true },
          is_enabled: true,
        },
      }]),
    };
    const service = new TelegramCommunityService(db as never, telegram as never, {} as never, {} as never);
    try {
      await (service as unknown as { tick: () => Promise<void> }).tick();
      expect(db.telegramCommunityConfig.update).toHaveBeenCalledWith({
        where: { id: 'owner' },
        data: {
          businessConnectionId: 'bc-123',
          businessOwnerId: '777',
          businessCanReply: true,
        },
      });
    } finally {
      service.onModuleDestroy();
      if (prevOwner === undefined) delete process.env.TELEGRAM_OWNER_CHAT_ID;
      else process.env.TELEGRAM_OWNER_CHAT_ID = prevOwner;
    }
  });

  it('queues and replies to incoming business_message with business_connection_id and no keyboard', async () => {
    const prevOwner = process.env.TELEGRAM_OWNER_CHAT_ID;
    process.env.TELEGRAM_OWNER_CHAT_ID = '777';
    const nowSec = Math.floor(Date.now() / 1000);
    const activeConfig = {
      id: 'owner',
      enabled: false,
      privateDM: false,
      secretaryMode: true,
      businessConnectionId: 'bc-123',
      businessOwnerId: '777',
      businessCanReply: true,
      brandId: 'brand-1',
      revision: 2,
      since: new Date(0),
    };
    const queuedItem = {
      id: 'msg-1',
      brandId: 'brand-1',
      chatId: '999',
      messageId: 55,
      senderId: '999',
      scope: 'business',
      businessConnectionId: 'bc-123',
      text: 'Salom, hamkorlik emas, oddiy savol: kanal nomi nima?',
      context: '',
      status: 'QUEUED',
      attempts: 0,
      receivedAt: new Date(nowSec * 1000),
    };
    const db = {
      automationPolicy: { findUnique: jest.fn().mockResolvedValue({ setupCompleted: true, emergencyStop: false, officePaused: false }) },
      brandOffice: { findUnique: jest.fn().mockResolvedValue({ paused: false }) },
      telegramCommunityConfig: { upsert: jest.fn().mockResolvedValue(activeConfig) },
      telegramCommunityMessage: {
        count: jest.fn().mockResolvedValue(0),
        upsert: jest.fn().mockResolvedValue(queuedItem),
        findFirst: jest.fn()
          .mockResolvedValueOnce({ id: 'msg-1' })
          .mockResolvedValueOnce(queuedItem)
          .mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({}),
      },
      agent: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'agent-cm',
          catalogKey: 'community-manager',
          status: 'ACTIVE',
          systemPrompt: 'Be helpful',
          model: 'AUTO',
        }),
      },
      brandProfile: {
        findUnique: jest.fn().mockResolvedValue({ id: 'brand-1', name: 'TechTunez', tone: 'Friendly', rules: 'Be polite' }),
      },
      communityPolicy: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const telegram = {
      getUpdates: jest.fn().mockResolvedValue([{
        update_id: 21,
        business_message: {
          message_id: 55,
          date: nowSec,
          business_connection_id: 'bc-123',
          chat: { id: 999, type: 'private' },
          from: { id: 999, is_bot: false },
          text: queuedItem.text,
        },
      }]),
      replyToMessage: jest.fn().mockResolvedValue({ message_id: 56, chat: { id: 999 } }),
    };
    const router = {
      generate: jest.fn().mockResolvedValue({
        status: 'success',
        provider: 'gemini',
        model: 'gemini-test',
        text: JSON.stringify({ action: 'reply', reply: 'Assalomu alaykum! Kanalimiz nomi TechTunez.', reason: 'routine' }),
      }),
    };
    const botMenu = { handle: jest.fn() };
    const service = new TelegramCommunityService(db as never, telegram as never, router as never, botMenu as never);
    try {
      await (service as unknown as { tick: () => Promise<void> }).tick();
      expect(db.telegramCommunityMessage.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ scope: 'business', businessConnectionId: 'bc-123' }),
        }),
      );
      expect(botMenu.handle).not.toHaveBeenCalled();
      expect(telegram.replyToMessage).toHaveBeenCalledWith(
        '999',
        55,
        'AI yordamchi: Assalomu alaykum! Kanalimiz nomi TechTunez.',
        undefined,
        'bc-123',
      );
    } finally {
      service.onModuleDestroy();
      if (prevOwner === undefined) delete process.env.TELEGRAM_OWNER_CHAT_ID;
      else process.env.TELEGRAM_OWNER_CHAT_ID = prevOwner;
    }
  });

  it('ignores owner outgoing business_message and activates 30-minute manual takeover for that chat', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const activeConfig = {
      id: 'owner',
      enabled: false,
      privateDM: false,
      secretaryMode: true,
      businessConnectionId: 'bc-123',
      businessOwnerId: '777',
      businessCanReply: true,
      brandId: 'brand-1',
      revision: 2,
      since: new Date(0),
    };
    const db = {
      telegramCommunityMessage: { upsert: jest.fn() },
    };
    const service = new TelegramCommunityService(db as never, {} as never, {} as never, {} as never);
    const ingestBusiness = (service as unknown as {
      ingestBusinessMessage: (c: unknown, m: unknown) => Promise<unknown>;
    }).ingestBusinessMessage.bind(service);

    // Owner replies manually in chat 999
    await ingestBusiness(activeConfig, {
      message_id: 60,
      date: nowSec,
      business_connection_id: 'bc-123',
      chat: { id: 999, type: 'private' },
      from: { id: 777, is_bot: false },
      text: 'Men o‘zim javob beraman',
    });
    expect(db.telegramCommunityMessage.upsert).not.toHaveBeenCalled();

    // Follow-up message from the other user in chat 999 within 30 minutes is ignored
    await ingestBusiness(activeConfig, {
      message_id: 61,
      date: nowSec + 5,
      business_connection_id: 'bc-123',
      chat: { id: 999, type: 'private' },
      from: { id: 999, is_bot: false },
      text: 'Rahmat, yana bir savol',
    });
    expect(db.telegramCommunityMessage.upsert).not.toHaveBeenCalled();
    service.onModuleDestroy();
  });

  it('skips business_message when secretaryMode is false or businessCanReply is false', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const db = { telegramCommunityMessage: { upsert: jest.fn() } };
    const service = new TelegramCommunityService(db as never, {} as never, {} as never, {} as never);
    const ingestBusiness = (service as unknown as {
      ingestBusinessMessage: (c: unknown, m: unknown) => Promise<unknown>;
    }).ingestBusinessMessage.bind(service);
    const msg = {
      message_id: 70,
      date: nowSec,
      business_connection_id: 'bc-123',
      chat: { id: 888, type: 'private' },
      from: { id: 888, is_bot: false },
      text: 'Salom',
    };

    await ingestBusiness(
      { secretaryMode: false, businessConnectionId: 'bc-123', businessOwnerId: '777', businessCanReply: true, brandId: 'brand-1' },
      msg,
    );
    await ingestBusiness(
      { secretaryMode: true, businessConnectionId: 'bc-123', businessOwnerId: '777', businessCanReply: false, brandId: 'brand-1' },
      msg,
    );
    expect(db.telegramCommunityMessage.upsert).not.toHaveBeenCalled();
    service.onModuleDestroy();
  });

  it('answers "Salom" in business_message with an instant 0-token prefixed quick reply', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const activeConfig = {
      id: 'owner',
      enabled: false,
      privateDM: false,
      secretaryMode: true,
      businessConnectionId: 'bc-123',
      businessOwnerId: '777',
      businessCanReply: true,
      brandId: 'brand-1',
      revision: 2,
      since: new Date(0),
    };
    const queuedItem = {
      id: 'msg-hi',
      brandId: 'brand-1',
      chatId: '999',
      messageId: 80,
      senderId: '999',
      scope: 'business',
      businessConnectionId: 'bc-123',
      text: 'Salom!',
      context: '',
      status: 'QUEUED',
      attempts: 0,
      receivedAt: new Date(nowSec * 1000),
    };
    const db = {
      automationPolicy: { findUnique: jest.fn().mockResolvedValue({ setupCompleted: true, emergencyStop: false, officePaused: false }) },
      brandOffice: { findUnique: jest.fn().mockResolvedValue({ paused: false }) },
      telegramCommunityConfig: { upsert: jest.fn().mockResolvedValue(activeConfig) },
      telegramCommunityMessage: {
        findFirst: jest.fn()
          .mockResolvedValueOnce(queuedItem)
          .mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const telegram = {
      replyToMessage: jest.fn().mockResolvedValue({ message_id: 81, chat: { id: 999 } }),
    };
    const router = { generate: jest.fn() };
    const service = new TelegramCommunityService(db as never, telegram as never, router as never, { handle: jest.fn() } as never);
    try {
      await (service as unknown as { process: (c: unknown, d: string | null) => Promise<void> }).process(activeConfig, null);
      expect(router.generate).not.toHaveBeenCalled();
      expect(telegram.replyToMessage).toHaveBeenCalledWith(
        '999',
        80,
        expect.stringContaining('AI yordamchi: Assalomu alaykum'),
        undefined,
        'bc-123',
      );
      expect(db.telegramCommunityMessage.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ provider: 'default-rule' }),
        }),
      );
    } finally {
      service.onModuleDestroy();
    }
  });

  it('routes real questions after a greeting to ModelRouterService and prefixes reply with "AI yordamchi: "', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const activeConfig = {
      id: 'owner',
      enabled: false,
      privateDM: false,
      secretaryMode: true,
      businessConnectionId: 'bc-123',
      businessOwnerId: '777',
      businessCanReply: true,
      brandId: 'brand-1',
      revision: 2,
      since: new Date(0),
    };
    const queuedItem = {
      id: 'msg-q',
      brandId: 'brand-1',
      chatId: '999',
      messageId: 82,
      senderId: '999',
      scope: 'business',
      businessConnectionId: 'bc-123',
      text: 'Salom, hamkorlik narxi qancha?',
      context: '',
      status: 'QUEUED',
      attempts: 0,
      receivedAt: new Date(nowSec * 1000),
    };
    const db = {
      automationPolicy: { findUnique: jest.fn().mockResolvedValue({ setupCompleted: true, emergencyStop: false, officePaused: false }) },
      brandOffice: { findUnique: jest.fn().mockResolvedValue({ paused: false }) },
      telegramCommunityConfig: { upsert: jest.fn().mockResolvedValue(activeConfig) },
      telegramCommunityMessage: {
        findFirst: jest.fn()
          .mockResolvedValueOnce(queuedItem)
          .mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({}),
      },
      agent: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'agent-cm',
          catalogKey: 'community-manager',
          status: 'ACTIVE',
          systemPrompt: 'Be helpful',
          model: 'AUTO',
        }),
      },
      brandProfile: {
        findUnique: jest.fn().mockResolvedValue({ id: 'brand-1', name: 'TechTunez', tone: 'Friendly', rules: 'Be polite' }),
      },
    };
    const telegram = {
      replyToMessage: jest.fn().mockResolvedValue({ message_id: 83, chat: { id: 999 } }),
    };
    const router = {
      generate: jest.fn().mockResolvedValue({
        status: 'success',
        provider: 'gemini',
        model: 'gemini-test',
        text: JSON.stringify({ action: 'reply', reply: 'Hamkorlik bo‘yicha ma’lumotni egamizga yetkazaman.', reason: 'pricing' }),
      }),
    };
    const service = new TelegramCommunityService(db as never, telegram as never, router as never, { handle: jest.fn() } as never);
    try {
      await (service as unknown as { process: (c: unknown, d: string | null) => Promise<void> }).process(activeConfig, null);
      expect(router.generate).toHaveBeenCalledTimes(1);
      expect(telegram.replyToMessage).toHaveBeenCalledWith(
        '999',
        82,
        'AI yordamchi: Hamkorlik bo‘yicha ma’lumotni egamizga yetkazaman.',
        undefined,
        'bc-123',
      );
    } finally {
      service.onModuleDestroy();
    }
  });

  it('marks duplicate business_message from the same sender within 5 minutes as IGNORED with 0 tokens', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const activeConfig = {
      id: 'owner',
      enabled: false,
      privateDM: false,
      secretaryMode: true,
      businessConnectionId: 'bc-123',
      businessOwnerId: '777',
      businessCanReply: true,
      brandId: 'brand-1',
      revision: 2,
      since: new Date(0),
    };
    const queuedItem = {
      id: 'msg-dup-2',
      brandId: 'brand-1',
      chatId: '999',
      messageId: 85,
      senderId: '999',
      scope: 'business',
      businessConnectionId: 'bc-123',
      text: 'salom!',
      context: '',
      status: 'QUEUED',
      attempts: 0,
      receivedAt: new Date(nowSec * 1000),
    };
    const db = {
      telegramCommunityMessage: {
        findFirst: jest.fn().mockResolvedValueOnce(queuedItem),
        findMany: jest.fn().mockResolvedValue([{ text: 'Salom' }]),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const telegram = { replyToMessage: jest.fn() };
    const router = { generate: jest.fn() };
    const service = new TelegramCommunityService(db as never, telegram as never, router as never, { handle: jest.fn() } as never);
    try {
      await (service as unknown as { process: (c: unknown, d: string | null) => Promise<void> }).process(activeConfig, null);
      expect(router.generate).not.toHaveBeenCalled();
      expect(telegram.replyToMessage).not.toHaveBeenCalled();
      expect(db.telegramCommunityMessage.update).toHaveBeenCalledWith({
        where: { id: 'msg-dup-2' },
        data: {
          status: 'IGNORED',
          reason: 'Duplicate message within 5-minute cooldown',
          provider: 'default-rule',
        },
      });
    } finally {
      service.onModuleDestroy();
    }
  });

  it('answers "Salom qandaysan" with 0-token combined quick reply without mentioning TechTunez', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const activeConfig = {
      id: 'owner',
      enabled: false,
      privateDM: false,
      secretaryMode: true,
      businessConnectionId: 'bc-123',
      businessOwnerId: '777',
      businessCanReply: true,
      brandId: 'brand-1',
      revision: 2,
      since: new Date(0),
    };
    const queuedItem = {
      id: 'msg-combo',
      brandId: 'brand-1',
      chatId: '999',
      messageId: 90,
      senderId: '999',
      scope: 'business',
      businessConnectionId: 'bc-123',
      text: 'Salom qandaysan',
      context: '',
      status: 'QUEUED',
      attempts: 0,
      receivedAt: new Date(nowSec * 1000),
    };
    const db = {
      automationPolicy: { findUnique: jest.fn().mockResolvedValue({ setupCompleted: true, emergencyStop: false, officePaused: false }) },
      brandOffice: { findUnique: jest.fn().mockResolvedValue({ paused: false }) },
      telegramCommunityConfig: { upsert: jest.fn().mockResolvedValue(activeConfig) },
      telegramCommunityMessage: {
        findFirst: jest.fn().mockResolvedValueOnce(queuedItem).mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const telegram = {
      replyToMessage: jest.fn().mockResolvedValue({ message_id: 91, chat: { id: 999 } }),
    };
    const router = { generate: jest.fn() };
    const service = new TelegramCommunityService(db as never, telegram as never, router as never, { handle: jest.fn() } as never);
    try {
      await (service as unknown as { process: (c: unknown, d: string | null) => Promise<void> }).process(activeConfig, null);
      expect(router.generate).not.toHaveBeenCalled();
      expect(telegram.replyToMessage).toHaveBeenCalledTimes(1);
      const sentText = telegram.replyToMessage.mock.calls[0][2] as string;
      expect(sentText.startsWith('AI yordamchi: ')).toBe(true);
      expect(sentText).toContain('Assalomu alaykum, rahmat yaxshi!');
      expect(sentText.toLowerCase()).not.toContain('techtunez');
    } finally {
      service.onModuleDestroy();
    }
  });

  it('sends a polite holding reply and records REVIEW + Atlas Inbox item when AI escalates a business_message', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const activeConfig = {
      id: 'owner',
      enabled: false,
      privateDM: false,
      secretaryMode: true,
      businessConnectionId: 'bc-123',
      businessOwnerId: '777',
      businessCanReply: true,
      brandId: 'brand-1',
      revision: 2,
      since: new Date(0),
    };
    const queuedItem = {
      id: 'msg-esc',
      brandId: 'brand-1',
      chatId: '999',
      messageId: 95,
      senderId: '999',
      scope: 'business',
      businessConnectionId: 'bc-123',
      text: 'Ertaga uchrashib shartnoma imzolaylik, byudjet 5000 dollar',
      context: '',
      status: 'QUEUED',
      attempts: 0,
      receivedAt: new Date(nowSec * 1000),
    };
    const txUpdate = jest.fn().mockResolvedValue({});
    const txInboxUpsert = jest.fn().mockResolvedValue({});
    const db = {
      telegramCommunityMessage: {
        findFirst: jest.fn().mockResolvedValueOnce(queuedItem).mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
      },
      agent: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'agent-cm',
          catalogKey: 'community-manager',
          status: 'ACTIVE',
          systemPrompt: 'Be helpful',
          model: 'AUTO',
        }),
      },
      brandProfile: {
        findUnique: jest.fn().mockResolvedValue({ id: 'brand-1', name: 'TechTunez', tone: 'Friendly', rules: 'Be polite' }),
      },
      $transaction: jest.fn((fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          telegramCommunityMessage: { update: txUpdate },
          officeInboxItem: { upsert: txInboxUpsert },
        }),
      ),
    };
    const telegram = {
      replyToMessage: jest.fn().mockResolvedValue({ message_id: 96, chat: { id: 999 } }),
    };
    const router = {
      generate: jest.fn().mockResolvedValue({
        status: 'success',
        provider: 'gemini',
        model: 'gemini-test',
        text: JSON.stringify({ action: 'escalate', reason: 'Needs Nurbek' }),
      }),
    };
    const service = new TelegramCommunityService(db as never, telegram as never, router as never, { handle: jest.fn() } as never);
    try {
      await (service as unknown as { process: (c: unknown, d: string | null) => Promise<void> }).process(activeConfig, null);
      expect(telegram.replyToMessage).toHaveBeenCalledWith(
        '999',
        95,
        'AI yordamchi: Xabaringizni oldim, Nurbekka yetkazib qo‘yaman — bo‘shashi bilan o‘zi sizga javob beradi.',
        undefined,
        'bc-123',
      );
      expect(txUpdate).toHaveBeenCalledWith({
        where: { id: 'msg-esc' },
        data: {
          status: 'REVIEW',
          reason: 'Needs Nurbek',
          reply: 'AI yordamchi: Xabaringizni oldim, Nurbekka yetkazib qo‘yaman — bo‘shashi bilan o‘zi sizga javob beradi.',
          provider: 'gemini',
        },
      });
      expect(txInboxUpsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { dedupeKey: 'telegram-community:msg-esc' },
          create: expect.objectContaining({ message: 'Needs Nurbek' }),
        }),
      );
    } finally {
      service.onModuleDestroy();
    }
  });

  it('creates PENDING record and sends inline approval buttons when added to an external group', async () => {
    const prevOwner = process.env.TELEGRAM_OWNER_CHAT_ID;
    process.env.TELEGRAM_OWNER_CHAT_ID = '777';
    const db = {
      telegramApprovedChat: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockResolvedValue({}),
      },
    };
    const telegram = {
      sendInlineKeyboard: jest.fn().mockResolvedValue({}),
    };
    const service = new TelegramCommunityService(db as never, telegram as never, {} as never, {} as never);
    try {
      await (service as unknown as {
        handleMyChatMember: (e: unknown, d: string | null) => Promise<void>;
      }).handleMyChatMember(
        {
          chat: { id: -100555, type: 'supergroup', title: 'Startup Chat' },
          from: { id: 42, username: 'alice' },
          new_chat_member: { status: 'administrator' },
        },
        '-100111',
      );
      expect(db.telegramApprovedChat.create).toHaveBeenCalledWith({
        data: {
          chatId: '-100555',
          title: 'Startup Chat',
          chatType: 'supergroup',
          addedBy: '@alice',
          status: 'PENDING',
        },
      });
      expect(telegram.sendInlineKeyboard).toHaveBeenCalledWith(
        '777',
        expect.stringContaining('Startup Chat'),
        [[
          { text: '✅ Ha, ruxsat berish', callback_data: 'approve_group:-100555' },
          { text: '❌ Yo‘q, jim tursin', callback_data: 'deny_group:-100555' },
        ]],
      );
    } finally {
      service.onModuleDestroy();
      if (prevOwner === undefined) delete process.env.TELEGRAM_OWNER_CHAT_ID;
      else process.env.TELEGRAM_OWNER_CHAT_ID = prevOwner;
    }
  });

  it('approves external group only for owner callback_query and ignores non-owner', async () => {
    const prevOwner = process.env.TELEGRAM_OWNER_CHAT_ID;
    process.env.TELEGRAM_OWNER_CHAT_ID = '777';
    const db = {
      telegramApprovedChat: {
        findUnique: jest.fn().mockResolvedValue({ chatId: '-100555', title: 'Startup Chat', status: 'PENDING' }),
        upsert: jest.fn().mockResolvedValue({}),
      },
    };
    const telegram = {
      answerCallbackQuery: jest.fn().mockResolvedValue(true),
      editMessageText: jest.fn().mockResolvedValue(true),
    };
    const service = new TelegramCommunityService(db as never, telegram as never, {} as never, {} as never);
    const handleCb = (service as unknown as {
      handleCallbackQuery: (cb: unknown) => Promise<void>;
    }).handleCallbackQuery.bind(service);
    try {
      // Non-owner is ignored
      await handleCb({ id: 'cb-1', from: { id: 999 }, data: 'approve_group:-100555' });
      expect(db.telegramApprovedChat.upsert).not.toHaveBeenCalled();

      // Owner approves
      await handleCb({
        id: 'cb-2',
        from: { id: 777 },
        message: { message_id: 12, chat: { id: 777 } },
        data: 'approve_group:-100555',
      });
      expect(db.telegramApprovedChat.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { chatId: '-100555' },
          update: { status: 'APPROVED' },
        }),
      );
      expect(telegram.answerCallbackQuery).toHaveBeenCalledWith('cb-2', 'Ruxsat berildi');
      expect(telegram.editMessageText).toHaveBeenCalledWith('777', 12, '✅ Ruxsat berildi: Startup Chat');
    } finally {
      service.onModuleDestroy();
      if (prevOwner === undefined) delete process.env.TELEGRAM_OWNER_CHAT_ID;
      else process.env.TELEGRAM_OWNER_CHAT_ID = prevOwner;
    }
  });

  it('queues replies in APPROVED external groups and ignores PENDING/DENIED groups with 0 tokens', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const config = {
      id: 'owner',
      enabled: false,
      privateDM: true,
      secretaryMode: false,
      brandId: 'brand-1',
      since: new Date(0),
    };
    const db = {
      telegramApprovedChat: {
        findUnique: jest.fn()
          .mockResolvedValueOnce({ status: 'APPROVED' })
          .mockResolvedValueOnce({ status: 'PENDING' })
          .mockResolvedValueOnce({ status: 'DENIED' }),
      },
      telegramCommunityMessage: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockResolvedValue({}),
      },
    };
    const service = new TelegramCommunityService(db as never, {} as never, {} as never, {} as never);
    const ingest = (service as unknown as {
      ingest: (c: unknown, m: unknown, d: string | null, b: string) => Promise<void>;
    }).ingest.bind(service);
    const msg = {
      message_id: 101,
      date: nowSec,
      chat: { id: -100555, type: 'supergroup' },
      from: { id: 321, is_bot: false },
      text: 'Bu haqda batafsil ayta olasizmi?',
      reply_to_message: { message_id: 100, is_automatic_forward: true },
    };

    await ingest(config, msg, '-100111', 'social_aios_bot');
    expect(db.telegramCommunityMessage.upsert).toHaveBeenCalledTimes(1);
    expect(db.telegramCommunityMessage.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ scope: 'external_group', chatId: '-100555' }),
      }),
    );

    await ingest(config, msg, '-100111', 'social_aios_bot');
    await ingest(config, msg, '-100111', 'social_aios_bot');
    expect(db.telegramCommunityMessage.upsert).toHaveBeenCalledTimes(1);
    service.onModuleDestroy();
  });

  it('stores non-owner business_connection and notifies owner on connect and disconnect', async () => {
    const prevOwner = process.env.TELEGRAM_OWNER_CHAT_ID;
    process.env.TELEGRAM_OWNER_CHAT_ID = '777';
    const existingConfig = { id: 'owner', businessOwnerId: '777', businessConnectionId: 'bc-owner', businessCanReply: true };
    const db = {
      telegramCommunityConfig: {
        upsert: jest.fn().mockResolvedValue(existingConfig),
        update: jest.fn(),
      },
    };
    const telegram = {
      publishText: jest.fn().mockResolvedValue({ message_id: 1, chat: { id: 777 } }),
    };
    const service = new TelegramCommunityService(db as never, telegram as never, {} as never, {} as never);
    const handleConn = (service as unknown as {
      handleBusinessConnection: (c: unknown, f?: unknown) => Promise<unknown>;
    }).handleBusinessConnection.bind(service);
    try {
      await handleConn({
        id: 'bc-user-1',
        user: { id: 888, username: 'ali_dev', first_name: 'Ali', last_name: 'Valiyev' },
        user_chat_id: 888,
        date: Math.floor(Date.now() / 1000),
        rights: { can_reply: true },
        is_enabled: true,
      }, existingConfig);

      expect(db.telegramCommunityConfig.update).not.toHaveBeenCalled();
      expect(telegram.publishText).toHaveBeenCalledWith(
        '777',
        '🔔 Yangi foydalanuvchi chat-botga ulandi: Ali Valiyev (@ali_dev). Endi bot uning Telegram Business chatlariga avtomatik javob beradi.',
      );

      await handleConn({
        id: 'bc-user-1',
        user: { id: 888, username: 'ali_dev', first_name: 'Ali', last_name: 'Valiyev' },
        user_chat_id: 888,
        date: Math.floor(Date.now() / 1000) + 10,
        rights: { can_reply: false },
        is_enabled: false,
      }, existingConfig);

      expect(telegram.publishText).toHaveBeenCalledWith(
        '777',
        'ℹ️ Ali Valiyev (@ali_dev) chat-botdan uzildi.',
      );
    } finally {
      service.onModuleDestroy();
      if (prevOwner === undefined) delete process.env.TELEGRAM_OWNER_CHAT_ID;
      else process.env.TELEGRAM_OWNER_CHAT_ID = prevOwner;
    }
  });

  it('replies to non-owner business_message with dynamic persona, anti-loop guard, and matching business_connection_id', async () => {
    const prevOwner = process.env.TELEGRAM_OWNER_CHAT_ID;
    process.env.TELEGRAM_OWNER_CHAT_ID = '777';
    const nowSec = Math.floor(Date.now() / 1000);
    const activeConfig = {
      id: 'owner',
      enabled: false,
      privateDM: false,
      secretaryMode: true,
      businessConnectionId: null,
      businessOwnerId: '777',
      businessCanReply: false,
      brandId: 'brand-1',
      revision: 3,
      since: new Date(0),
    };
    const queuedItem = {
      id: 'msg-other-1',
      brandId: 'brand-1',
      chatId: '555',
      messageId: 120,
      senderId: '555',
      scope: 'business',
      businessConnectionId: 'bc-other',
      text: 'Ertaga uchrashuv nechida?',
      context: '',
      status: 'QUEUED',
      attempts: 0,
      receivedAt: new Date(nowSec * 1000),
    };
    const db = {
      automationPolicy: { findUnique: jest.fn().mockResolvedValue({ setupCompleted: true, emergencyStop: false, officePaused: false }) },
      brandOffice: { findUnique: jest.fn().mockResolvedValue({ paused: false }) },
      telegramCommunityConfig: { upsert: jest.fn().mockResolvedValue(activeConfig) },
      telegramCommunityMessage: {
        upsert: jest.fn().mockResolvedValue(queuedItem),
        findFirst: jest.fn().mockResolvedValueOnce(queuedItem).mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue({}),
      },
      agent: {
        findUnique: jest.fn().mockResolvedValue({
          id: 'agent-cm',
          catalogKey: 'community-manager',
          status: 'ACTIVE',
          systemPrompt: 'Be helpful',
          model: 'AUTO',
        }),
      },
      brandProfile: {
        findUnique: jest.fn().mockResolvedValue({ id: 'brand-1', name: 'TechTunez', tone: 'Friendly', rules: 'Be polite' }),
      },
    };
    const telegram = {
      publishText: jest.fn().mockResolvedValue({ message_id: 2, chat: { id: 777 } }),
      replyToMessage: jest.fn().mockResolvedValue({ message_id: 121, chat: { id: 555 } }),
    };
    const router = {
      generate: jest.fn().mockResolvedValue({
        status: 'success',
        provider: 'gemini',
        model: 'gemini-test',
        text: JSON.stringify({ action: 'reply', reply: 'Sardor hozir band, xabaringizni qoldiring.', reason: 'routine' }),
      }),
    };
    const service = new TelegramCommunityService(db as never, telegram as never, router as never, { handle: jest.fn() } as never);
    try {
      await (service as unknown as {
        handleBusinessConnection: (c: unknown, f?: unknown) => Promise<unknown>;
      }).handleBusinessConnection({
        id: 'bc-other',
        user: { id: 888, username: 'sardor_uz', first_name: 'Sardor' },
        user_chat_id: 888,
        date: nowSec,
        rights: { can_reply: true },
        is_enabled: true,
      }, activeConfig);

      // Anti-loop: message from connected user (888) itself is ignored
      await (service as unknown as {
        ingestBusinessMessage: (c: unknown, m: unknown) => Promise<unknown>;
      }).ingestBusinessMessage(activeConfig, {
        message_id: 119,
        date: nowSec,
        business_connection_id: 'bc-other',
        chat: { id: 444, type: 'private' },
        from: { id: 888, is_bot: false },
        text: 'Salom o‘zim yozdim',
      });
      expect(db.telegramCommunityMessage.upsert).not.toHaveBeenCalled();

      // Incoming message from another user (555) is accepted
      await (service as unknown as {
        ingestBusinessMessage: (c: unknown, m: unknown) => Promise<unknown>;
      }).ingestBusinessMessage(activeConfig, {
        message_id: 120,
        date: nowSec,
        business_connection_id: 'bc-other',
        chat: { id: 555, type: 'private' },
        from: { id: 555, is_bot: false },
        text: queuedItem.text,
      });
      expect(db.telegramCommunityMessage.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({ scope: 'business', businessConnectionId: 'bc-other' }),
        }),
      );

      await (service as unknown as { process: (c: unknown, d: string | null) => Promise<void> }).process(activeConfig, null);
      expect(router.generate).toHaveBeenCalledTimes(1);
      const systemMsg = (router.generate.mock.calls[0][0] as { messages: Array<{ role: string; content: string }> }).messages[0].content;
      expect(systemMsg).toContain('Sen @sardor_uz (Sardor) ning aqlli yordamchisisan');
      expect(systemMsg).not.toContain("You are Nurbek's personal AI assistant");
      expect(telegram.replyToMessage).toHaveBeenCalledWith(
        '555',
        120,
        'AI yordamchi: Sardor hozir band, xabaringizni qoldiring.',
        undefined,
        'bc-other',
      );
    } finally {
      service.onModuleDestroy();
      if (prevOwner === undefined) delete process.env.TELEGRAM_OWNER_CHAT_ID;
      else process.env.TELEGRAM_OWNER_CHAT_ID = prevOwner;
    }
  });
});
