import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import sharp from 'sharp';
import { DatabaseService } from '../database/database.service';
import { getConfiguredTarget, type TargetReader } from './integration-targets';
import { ContentService } from '../content/content.service';
import type { DeliveryResult } from './delivery';

export type InstagramComment = {
  id: string;
  message: string;
  createdTime: string;
  canReply: boolean;
  isHidden?: boolean;
  from?: { id: string; isOwner: boolean };
  replies?: { id: string; from?: { isOwner: boolean } }[];
  repliesHasMore?: boolean;
};
interface Account {
  _id: string;
  platform: string;
  username: string;
  isActive: boolean;
  enabled?: boolean;
  needsReconnection?: boolean;
}
export type InstagramDeliveryResult = DeliveryResult & { permalink?: string };

interface ZernioPost {
  _id: string;
  externalId?: string;
  status: string;
  content?: string;
  publishedAt?: string;
  createdAt?: string;
  mediaItems?: { type?: string; url?: string }[];
  platforms?: {
    accountId: string | { _id: string };
    platform: string;
    status: string;
    platformPostId?: string;
    platformPostUrl?: string;
    publishedAt?: string;
  }[];
}

export interface PublishedInstagramPost {
  zernioPostId: string;
  platformPostId?: string;
  platformPostUrl?: string;
  content: string;
  format: 'reels' | 'carousel' | 'image' | 'text';
  publishedAt: Date;
}

@Injectable()
export class InstagramService {
  constructor(private readonly content: ContentService, private readonly db: DatabaseService) {}

  async getTarget(db: TargetReader = this.db) {
    const target = await getConfiguredTarget(db, 'instagram');
    if (!target || !/^[a-zA-Z0-9_-]{1,100}$/.test(target))
      throw new ServiceUnavailableException('Instagram account not configured');
    return target;
  }
  private async request<T>(
    path: string,
    body?: object,
    idempotencyKey?: string,
  ): Promise<T> {
    const key = process.env.ZERNIO_API_KEY;
    if (!key) throw new ServiceUnavailableException('Zernio is not configured');
    const response = await fetch(`https://zernio.com/api/v1/${path}`, {
      method: body ? 'POST' : 'GET',
      headers: {
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        ...(idempotencyKey ? { 'Idempotency-Key': idempotencyKey } : {}),
      },
      body: body ? JSON.stringify(body) : undefined,
      redirect: 'error',
      signal: AbortSignal.timeout(90000),
    }).catch(() => {
      throw new ServiceUnavailableException('Zernio connection failed');
    });
    if (!response.ok)
      throw new ServiceUnavailableException(`Zernio HTTP ${response.status}`);
    return (await response.json()) as T;
  }
  async postAnalytics(postId: string, accountId: string) {
    const query = new URLSearchParams({
      postId,
      platform: 'instagram',
      accountId,
    });
    const data = await this.request<{
      postId?: string;
      latePostId?: string | null;
      platformAnalytics?: {
        platform: string;
        accountId: string;
        status: string;
        syncStatus: string;
        analytics?: Record<string, unknown>;
      }[];
    }>('analytics?' + query.toString());
    if (data.postId !== postId && data.latePostId !== postId)
      throw new ServiceUnavailableException(
        'Instagram analytics post could not be verified',
      );
    const record = data.platformAnalytics?.find(
      (item) =>
        item.platform === 'instagram' &&
        item.accountId === accountId &&
        item.status === 'published' &&
        item.syncStatus === 'synced',
    );
    if (!record?.analytics)
      throw new ServiceUnavailableException(
        'Instagram analytics are unavailable or syncing',
      );
    return record.analytics;
  }

  async listPublishedPosts(accountId: string, limit = 50): Promise<PublishedInstagramPost[]> {
    const query = new URLSearchParams({
      status: 'published',
      limit: String(Math.min(Math.max(limit, 1), 100)),
    });
    const data = await this.request<{ posts?: ZernioPost[]; data?: ZernioPost[] }>(
      `posts?${query.toString()}`,
    );
    const rawPosts = Array.isArray(data.posts)
      ? data.posts
      : Array.isArray(data.data)
        ? data.data
        : [];
    const items: PublishedInstagramPost[] = [];
    for (const post of rawPosts) {
      if (!post?._id || typeof post._id !== 'string') continue;
      const entry = this.platform(post, accountId);
      if (!entry || entry.status !== 'published') continue;
      const url =
        typeof entry.platformPostUrl === 'string' &&
        /^https:\/\/(?:www\.)?instagram\.com\//i.test(entry.platformPostUrl)
          ? entry.platformPostUrl
          : undefined;
      const media = Array.isArray(post.mediaItems) ? post.mediaItems : [];
      const hasVideo =
        media.some((m) => m?.type === 'video') ||
        Boolean(url && /\/reel\//i.test(url));
      const format: PublishedInstagramPost['format'] = hasVideo
        ? 'reels'
        : media.length > 1
          ? 'carousel'
          : media.length === 1
            ? 'image'
            : 'text';
      const stamp = entry.publishedAt ?? post.publishedAt ?? post.createdAt;
      const parsedDate = stamp && Number.isFinite(Date.parse(stamp)) ? new Date(stamp) : new Date();
      items.push({
        zernioPostId: post._id,
        platformPostId: typeof entry.platformPostId === 'string' ? entry.platformPostId : undefined,
        platformPostUrl: url,
        content: typeof post.content === 'string' ? post.content.trim() : '',
        format,
        publishedAt: parsedDate,
      });
    }
    return items;
  }

  async accounts() {
    const data = await this.request<{ accounts: Account[] }>('accounts');
    return data.accounts
      .filter((a) => a.platform === 'instagram')
      .map((a) => ({
        id: a._id,
        username: a.username,
        active:
          a.isActive === true &&
          a.enabled !== false &&
          a.needsReconnection !== true,
      }));
  }
  async status() {
    const accounts = await this.accounts();
    const target = await getConfiguredTarget(this.db, 'instagram');
    const account = accounts.find((a) => a.id === target);
    return {
      connected: account?.active === true,
      account,
      accounts,
      publishingEnabled: process.env.ENABLE_ZERNIO_PUBLISHING === 'true',
    };
  }
  private async inboxList(resource: 'comments' | 'conversations') {
    const accountId = await this.getTarget();
    const query = new URLSearchParams({ platform: 'instagram', accountId, limit: '20', sortOrder: 'desc' });
    const result = await this.request<{
      data: Record<string, unknown>[];
      pagination?: { hasMore: boolean };
      meta?: { accountsQueried?: number; accountsFailed?: number; accountsSkipped?: { accountId: string }[] };
    }>(`inbox/${resource}?${query}`);
    if (!Array.isArray(result.data) || result.meta?.accountsQueried !== 1 || result.meta?.accountsFailed || result.meta?.accountsSkipped?.some(account => account.accountId === accountId))
      throw new ServiceUnavailableException('Instagram inbox access unavailable');
    const items = result.data.filter(item => item.platform === 'instagram' && item.accountId === accountId && item.isAd !== true && typeof item.id === 'string');
    return { items, hasMore: result.pagination?.hasMore ?? false, checkedAt: new Date().toISOString() };
  }
  async inboxOverview() {
    const [posts, conversations] = await Promise.allSettled([this.inboxList('comments'), this.inboxList('conversations')]);
    return { posts: posts.status === 'fulfilled' ? posts.value : null, conversations: conversations.status === 'fulfilled' ? conversations.value : null };
  }
  async inboxComments(postId: string) {
    const accountId = await this.getTarget();
    const posts = await this.inboxList('comments');
    if (!posts.items.some(post => post.id === postId)) throw new ServiceUnavailableException('Instagram post could not be verified');
    const query = new URLSearchParams({ accountId, limit: '50' });
    const result = await this.request<{ comments: Record<string, unknown>[]; pagination?: { hasMore: boolean } }>(`inbox/comments/${encodeURIComponent(postId)}?${query}`);
    if (!Array.isArray(result.comments)) throw new ServiceUnavailableException('Instagram comments unavailable');
    return { comments: result.comments, hasMore: result.pagination?.hasMore ?? false };
  }
  async communityPosts() { return this.inboxList('comments'); }
  async communityComments(accountId: string, postId: string, commentId?: string) {
    if (await this.getTarget() !== accountId) throw new ServiceUnavailableException('Instagram target changed');
    const query = new URLSearchParams({ accountId, limit: '50', view: 'full' });
    if (commentId) query.set('commentId', commentId);
    const result = await this.request<{
      comments: InstagramComment[];
      comment?: InstagramComment;
      pagination?: { hasMore: boolean };
      post?: { productType?: string };
      meta?: { accountId: string; platform: string; adComments?: unknown };
    }>(`inbox/comments/${encodeURIComponent(postId)}?${query}`);
    if (result.meta?.accountId !== accountId || result.meta?.platform !== 'instagram' || result.meta.adComments || !Array.isArray(result.comments))
      throw new ServiceUnavailableException('Comment scope could not be verified');
    return result;
  }
  async replyToComment(accountId: string, postId: string, commentId: string, message: string, attemptId: string) {
    if (await this.getTarget() !== accountId) throw new ServiceUnavailableException('Instagram target changed');
    const result = await this.request<{ success: boolean; data?: { commentId: string; isReply: boolean } }>(
      `inbox/comments/${encodeURIComponent(postId)}`, { accountId, commentId, message }, attemptId,
    );
    if (result.success !== true || result.data?.isReply !== true || !result.data.commentId)
      throw new ServiceUnavailableException('Reply outcome is unknown');
    return result.data.commentId;
  }
  jpeg(image: Buffer) {
    return sharp(image)
      .flatten({ background: '#FFFFFF' })
      .resize(1080, 1350, { fit: 'contain', background: '#FFFFFF' })
      .jpeg({ quality: 90 })
      .toBuffer();
  }
  async prepareImage(draftId: string) {
    return this.jpeg(await this.content.getImage(draftId));
  }
  async uploadMedia(
    file: Blob,
    filename: string,
    gate: <T>(send: () => Promise<T>) => Promise<T>,
  ) {
    const presigned = await gate(() =>
      this.request<{
        uploadUrl: string;
        publicUrl: string;
      }>('media/presign', {
        filename,
        contentType: file.type,
        size: file.size,
      }),
    );
    const upload = new URL(presigned.uploadUrl);
    const media = new URL(presigned.publicUrl);
    if (
      upload.protocol !== 'https:' ||
      upload.username ||
      upload.password ||
      upload.port ||
      !upload.hostname.endsWith('.r2.cloudflarestorage.com') ||
      media.protocol !== 'https:' ||
      media.hostname !== 'media.zernio.com' ||
      media.username ||
      media.password ||
      media.port
    )
      throw new Error('Unexpected media host');
    const response = await gate(() =>
      fetch(upload, {
        method: 'PUT',
        headers: { 'Content-Type': file.type },
        body: file,
        redirect: 'error',
        signal: AbortSignal.timeout(60000),
      }),
    );
    if (!response.ok) throw new Error('Media upload failed');
    return media.href;
  }
  async publishMedia(
    target: string,
    caption: string,
    mediaItems: { url: string; type: 'image' | 'video'; instagramThumbnail?: string }[],
    attemptId: string,
  ) {
    const result = await this.request<{ post?: ZernioPost }>(
      'posts',
      {
        content: caption,
        mediaItems,
        platforms: [{ platform: 'instagram', accountId: target }],
        publishNow: true,
        externalId: attemptId,
      },
      attemptId,
    );
    return this.result(result.post, target);
  }

  async reconcile(
    target: string,
    externalId?: string,
    attemptId?: string,
  ): Promise<InstagramDeliveryResult> {
    if (externalId) {
      const { post } = await this.request<{ post?: ZernioPost }>(
        `posts/${encodeURIComponent(externalId)}`,
      );
      if (post?._id !== externalId)
        throw new ServiceUnavailableException('Unexpected Zernio post');
      return this.result(post, target);
    }

    if (attemptId) {
      const filter = new URLSearchParams({ externalId: attemptId, limit: '2' });
      const { posts } = await this.request<{ posts?: ZernioPost[] }>(
        `posts?${filter}`,
      );
      if (
        posts?.length === 1 &&
        posts[0].externalId === attemptId &&
        this.platform(posts[0], target)
      )
        return this.result(posts[0], target);
    }
    return { status: 'UNCERTAIN', reason: 'ZERNIO_LOOKUP_UNCONFIRMED' };
  }

  private platform(post: ZernioPost | undefined, target: string) {
    const platforms = Array.isArray(post?.platforms) ? post.platforms : [];
    return platforms.find(
      (item) =>
        item?.platform === 'instagram' &&
        (typeof item.accountId === 'string'
          ? item.accountId
          : item.accountId?._id) === target,
    );
  }

  private result(post: ZernioPost | undefined, target: string): InstagramDeliveryResult {
    const externalId =
      typeof post?._id === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(post._id)
        ? post._id
        : undefined;
    const platform = this.platform(post, target);
    const rawUrl = typeof platform?.platformPostUrl === 'string' ? platform.platformPostUrl : undefined;
    const isCompleted =
      platform?.status === 'published' ||
      platform?.status === 'completed' ||
      (Boolean(rawUrl) && platform?.status !== 'failed');
    if (externalId && isCompleted) {
      const permalink = rawUrl
        ? /^https:\/\/(?:www\.)?instagram\.com\/(?:reel|p)\/([A-Za-z0-9_-]+)\/?(?:[?#].*)?$/.exec(rawUrl)
        : undefined;
      return {
        status: 'PUBLISHED', externalId,
        ...(permalink ? { permalink: rawUrl } : {}),
      };
    }
    if (
      externalId &&
      post?.status === 'failed' &&
      platform?.status === 'failed' &&
      !platform.platformPostId
    )
      return { status: 'FAILED', externalId, reason: 'ZERNIO_POST_FAILED' };
    return {
      status: 'UNCERTAIN',
      externalId,
      reason: 'ZERNIO_STATUS_UNCONFIRMED',
    };
  }
}
