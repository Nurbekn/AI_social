jest.mock('../database/database.service', () => ({ DatabaseService: class {} }));
import { InstagramService } from './instagram.service';
import type { ContentService } from '../content/content.service';
import type { DatabaseService } from '../database/database.service';

const target = 'account_1';
const service = () => new InstagramService({} as ContentService, {
  integrationTarget: { findUnique: jest.fn().mockResolvedValue({ platform: 'instagram', targetId: target }) },
} as unknown as DatabaseService);

describe('Instagram read-only inbox', () => {
  const oldKey = process.env.ZERNIO_API_KEY;
  afterEach(() => { global.fetch = originalFetch; process.env.ZERNIO_API_KEY = oldKey; });
  const originalFetch = global.fetch;
  it('filters other accounts and ads from the configured account', async () => {
    process.env.ZERNIO_API_KEY = 'test-key';
    global.fetch = jest.fn().mockImplementation(async (url: string) => {
      expect(url).toContain('accountId=account_1');
      return { ok: true, json: async () => ({
        data: [
          { id: 'p1', platform: 'instagram', accountId: target },
          { id: 'p2', platform: 'instagram', accountId: 'another' },
          { id: 'p3', platform: 'instagram', accountId: target, isAd: true },
        ],
        meta: { accountsQueried: 1, accountsFailed: 0 }, pagination: { hasMore: false },
      }) };
    }) as typeof fetch;
    const result = await service().inboxOverview();
    expect(result.posts?.items).toEqual([{ id: 'p1', platform: 'instagram', accountId: target }]);
    expect(result.conversations?.items).toHaveLength(1);
  });
  it('marks each inbox permission unavailable when provider metadata is incomplete', async () => {
    process.env.ZERNIO_API_KEY = 'test-key';
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [], meta: {} }) }) as typeof fetch;
    expect(await service().inboxOverview()).toEqual({ posts: null, conversations: null });
  });
  it('rejects a changed account before reading or sending a community reply', async () => {
    process.env.ZERNIO_API_KEY = 'test-key';
    global.fetch = jest.fn() as typeof fetch;
    await expect(service().communityComments('another', 'post1')).rejects.toThrow('Instagram target changed');
    await expect(service().replyToComment('another', 'post1', 'comment1', 'reply', 'attempt1')).rejects.toThrow('Instagram target changed');
    expect(global.fetch).not.toHaveBeenCalled();
  });
  it('rejects unverified comment metadata', async () => {
    process.env.ZERNIO_API_KEY = 'test-key';
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ comments: [], meta: { accountId: target, platform: 'facebook' } }) }) as typeof fetch;
    await expect(service().communityComments(target, 'post1')).rejects.toThrow('Comment scope could not be verified');
  });
  it('sends only a public comment reply with an idempotency key', async () => {
    process.env.ZERNIO_API_KEY = 'test-key';
    global.fetch = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ success: true, data: { commentId: 'reply1', isReply: true } }) }) as typeof fetch;
    await expect(service().replyToComment(target, 'post1', 'comment1', 'hello', 'attempt1')).resolves.toBe('reply1');
    const [url, options] = (global.fetch as jest.Mock).mock.calls[0];
    expect(url).toContain('/inbox/comments/post1');
    expect(options.method).toBe('POST');
    expect(options.headers['Idempotency-Key']).toBe('attempt1');
    expect(JSON.parse(options.body)).toEqual({ accountId: target, commentId: 'comment1', message: 'hello' });
  });

});
