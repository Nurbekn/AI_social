import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { InstagramService } from '../publishing/instagram.service';
import { TelegramService } from '../publishing/telegram.service';
import {
  extractTelegramMessageId,
  extractTelegramPublicUsername,
  parseOldestTelegramMessageId,
  parseTelegramPublicChannelHtml,
} from './telegram-public-metrics';

export interface MetricsSyncOptions {
  platform?: 'telegram' | 'instagram' | 'all';
  brandId?: string;
}

export interface MetricsSyncResult {
  syncedAt: string;
  telegram: {
    channel: string | null;
    subscribers: number | null;
    postsChecked: number;
    postsUpdated: number;
    warning?: string;
  };
  instagram: {
    reelsBackfilled: number;
    postsChecked: number;
    postsUpdated: number;
    warning?: string;
  };
}

const BOOT_SYNC_DELAY_MS = 45_000;
const PERIODIC_SYNC_INTERVAL_MS = 30 * 60_000;
const PUBLIC_FETCH_TIMEOUT_MS = 10_000;

@Injectable()
export class MetricsSyncService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(MetricsSyncService.name);
  private bootTimer?: ReturnType<typeof setTimeout>;
  private intervalTimer?: ReturnType<typeof setInterval>;
  private syncing = false;
  private lastSyncedAt: string | null = null;
  private lastResult: MetricsSyncResult | null = null;
  private resolvedTelegramUsername: string | null = null;

  constructor(
    private readonly db: DatabaseService,
    private readonly telegram: TelegramService,
    private readonly instagram: InstagramService,
  ) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || process.env.ENABLE_LOCAL_SCHEDULER !== 'true') {
      return;
    }
    this.bootTimer = setTimeout(() => {
      void this.syncAll({ platform: 'all' }).catch((error: unknown) => {
        this.logger.warn(`Initial metrics sync failed: ${this.errorText(error)}`);
      });
      this.intervalTimer = setInterval(() => {
        void this.syncAll({ platform: 'all' }).catch((error: unknown) => {
          this.logger.warn(`Periodic metrics sync failed: ${this.errorText(error)}`);
        });
      }, PERIODIC_SYNC_INTERVAL_MS);
      this.intervalTimer.unref();
    }, BOOT_SYNC_DELAY_MS);
    this.bootTimer.unref();
  }

  onModuleDestroy() {
    if (this.bootTimer) clearTimeout(this.bootTimer);
    if (this.intervalTimer) clearInterval(this.intervalTimer);
  }

  getStatus() {
    return {
      syncing: this.syncing,
      lastSyncedAt: this.lastSyncedAt,
      lastResult: this.lastResult,
    };
  }

  getTelegramUsername(): string | null {
    return this.resolvedTelegramUsername;
  }

  async syncAll(options: MetricsSyncOptions = {}): Promise<MetricsSyncResult> {
    if (this.syncing && this.lastResult) {
      return this.lastResult;
    }
    this.syncing = true;
    const platform = options.platform ?? 'all';
    const result: MetricsSyncResult = {
      syncedAt: new Date().toISOString(),
      telegram: {
        channel: null,
        subscribers: null,
        postsChecked: 0,
        postsUpdated: 0,
      },
      instagram: {
        reelsBackfilled: 0,
        postsChecked: 0,
        postsUpdated: 0,
      },
    };

    try {
      const resolvedBrand = await this.resolveBrand(options.brandId);

      if (platform === 'all' || platform === 'telegram') {
        result.telegram = await this.syncTelegram(resolvedBrand?.id);
      }

      if (platform === 'all' || platform === 'instagram') {
        result.instagram = await this.syncInstagram(resolvedBrand);
      }

      result.syncedAt = new Date().toISOString();
      this.lastSyncedAt = result.syncedAt;
      this.lastResult = result;
      return result;
    } finally {
      this.syncing = false;
    }
  }

  private async resolveBrand(requestedBrandId?: string) {
    if (requestedBrandId) {
      const found = await this.db.brandProfile.findUnique({
        where: { id: requestedBrandId },
        select: { id: true, name: true },
      });
      if (found) return found;
    }
    const policy = await this.db.automationPolicy.findUnique({
      where: { id: 'owner' },
      select: { setupBrandId: true },
    });
    const preferredId =
      policy?.setupBrandId ??
      process.env.TELEGRAM_ANALYTICS_BRAND_ID ??
      process.env.ZERNIO_ANALYTICS_BRAND_ID;
    if (preferredId) {
      const found = await this.db.brandProfile.findUnique({
        where: { id: preferredId },
        select: { id: true, name: true },
      });
      if (found) return found;
    }
    return this.db.brandProfile.findFirst({
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true },
    });
  }

  private async syncTelegram(brandId?: string): Promise<MetricsSyncResult['telegram']> {
    const out: MetricsSyncResult['telegram'] = {
      channel: null,
      subscribers: null,
      postsChecked: 0,
      postsUpdated: 0,
    };

    let target: string;
    try {
      target = await this.telegram.getTarget();
      out.channel = target;
    } catch (error) {
      out.warning = `Telegram kanali sozlanmagan: ${this.errorText(error)}`;
      return out;
    }

    // 1. Fetch channel subscriber count via Telegram Bot API getChatMemberCount
    try {
      const count = await this.telegram.memberCount(target);
      out.subscribers = count;
      if (brandId) {
        const recent = await this.db.audienceSnapshot.findFirst({
          where: {
            brandId,
            platform: 'telegram',
            account: target,
            source: 'telegram-bot',
            capturedAt: { gte: new Date(Date.now() - 10 * 60_000) },
          },
          orderBy: { capturedAt: 'desc' },
        });
        if (!recent || recent.followers !== count) {
          await this.db.audienceSnapshot.create({
            data: {
              brandId,
              platform: 'telegram',
              account: target,
              source: 'telegram-bot',
              provenance: 'Bot API getChatMemberCount',
              followers: count,
              capturedAt: new Date(),
            },
          });
        }
      }
    } catch (error) {
      this.logger.warn(`Telegram subscriber sync failed: ${this.errorText(error)}`);
      out.warning = 'Telegram obunachilar sonini olishda xatolik yuz berdi.';
    }

    // 2. Resolve public @username (from target or Telegram Bot API getChat) and parse views & reactions from https://t.me/s/<username>
    let username = extractTelegramPublicUsername(target);
    if (!username && typeof this.telegram.getChatUsername === 'function') {
      try {
        username = await this.telegram.getChatUsername(target);
      } catch (error) {
        this.logger.warn(`Telegram getChat username lookup failed: ${this.errorText(error)}`);
      }
    }
    if (username) {
      this.resolvedTelegramUsername = username;
    }
    if (!username) {
      if (!out.warning) {
        out.warning = 'Yopiq Telegram kanali uchun post ko‘rishlari t.me/s orqali olinmaydi.';
      }
      return out;
    }

    const since = new Date(Date.now() - 90 * 86_400_000);
    const pubs = await this.db.publication.findMany({
      where: {
        platform: 'telegram',
        status: 'PUBLISHED',
        publishedAt: { gte: since },
        externalId: { not: null },
      },
      orderBy: { publishedAt: 'desc' },
      take: 60,
    });
    out.postsChecked = pubs.length;
    if (!pubs.length) return out;

    const fetchPreviewPage = async (beforeId?: string): Promise<string | null> => {
      const url = beforeId
        ? `https://t.me/s/${encodeURIComponent(username!)}?before=${encodeURIComponent(beforeId)}`
        : `https://t.me/s/${encodeURIComponent(username!)}`;
      const response = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; AI-OS-MetricsSync/1.0)',
          Accept: 'text/html,application/xhtml+xml',
        },
        signal: AbortSignal.timeout(PUBLIC_FETCH_TIMEOUT_MS),
      });
      if (!response.ok) {
        if (!beforeId) out.warning = `t.me/s/${username} javob bermadi (HTTP ${response.status}).`;
        return null;
      }
      return response.text();
    };

    let html: string | null;
    try {
      html = await fetchPreviewPage();
    } catch (error) {
      this.logger.warn(`Telegram public preview fetch failed for @${username}: ${this.errorText(error)}`);
      out.warning = `t.me/s/${username} sahifasiga ulanib bo‘lmadi.`;
      return out;
    }
    if (!html) return out;

    const parsed = parseTelegramPublicChannelHtml(html, username);
    // If some published posts weren't on the latest page, fetch one earlier page (?before=<oldestId>)
    const pubIds = pubs
      .map((pub) => extractTelegramMessageId(pub.externalId))
      .filter((id): id is string => Boolean(id));
    if (pubIds.some((id) => !parsed.has(id))) {
      const oldest = parseOldestTelegramMessageId(html, username);
      if (oldest) {
        try {
          const olderHtml = await fetchPreviewPage(oldest);
          if (olderHtml) {
            for (const [id, m] of parseTelegramPublicChannelHtml(olderHtml, username)) {
              if (!parsed.has(id)) parsed.set(id, m);
            }
          }
        } catch {
          /* non-fatal pagination error */
        }
      }
    }

    const now = new Date();
    const hourBucket = now.toISOString().slice(0, 13);

    for (const pub of pubs) {
      const msgId = extractTelegramMessageId(pub.externalId);
      if (!msgId) continue;
      const metric = parsed.get(msgId);
      if (!metric) continue;
      const publishedAt = pub.publishedAt ?? pub.createdAt;
      const capturedAt = new Date(Math.max(+now, +publishedAt));
      const snapshotKey = `telegram-public:${pub.id}:${hourBucket}`;
      await this.db.contentMetric.upsert({
        where: { snapshotKey },
        update: {
          views: metric.views,
          reactions: metric.reactions,
          comments: metric.comments,
          capturedAt,
          collectedAt: now,
        },
        create: {
          draftId: pub.draftId,
          publicationId: pub.id,
          platform: 'telegram',
          views: metric.views,
          reactions: metric.reactions,
          comments: metric.comments,
          source: 'telegram-public',
          provenance: `https://t.me/s/${username}/${msgId}`,
          capturedAt,
          collectedAt: now,
          snapshotKey,
        },
      });
      out.postsUpdated++;
    }

    return out;
  }

  private async syncInstagram(
    brand?: { id: string; name: string } | null,
  ): Promise<MetricsSyncResult['instagram']> {
    const out: MetricsSyncResult['instagram'] = {
      reelsBackfilled: 0,
      postsChecked: 0,
      postsUpdated: 0,
    };

    let target: string | null = null;
    try {
      target = await this.instagram.getTarget();
    } catch {
      target = null;
    }

    // 1. Reconcile ALL published Instagram posts/Reels from Zernio API + daily plans
    const brandName = brand?.name ?? 'TechTunez';
    if (target && typeof this.instagram.listPublishedPosts === 'function') {
      out.reelsBackfilled += await this.reconcileZernioPublishedPosts(target, brandName);
    }
    out.reelsBackfilled += await this.backfillPublishedReels(target, brandName);

    if (!target) {
      out.warning = 'Instagram manzili (Zernio target) sozlanmagan.';
      return out;
    }

    // 2. Fetch post/Reel metrics from Zernio API when available
    const since = new Date(Date.now() - 90 * 86_400_000);
    const pubs = await this.db.publication.findMany({
      where: {
        platform: 'instagram',
        status: 'PUBLISHED',
        publishedAt: { gte: since },
        externalId: { not: null },
      },
      orderBy: { publishedAt: 'desc' },
      take: 25,
    });
    out.postsChecked = pubs.length;
    if (!pubs.length) return out;

    const now = new Date();
    const hourBucket = now.toISOString().slice(0, 13);

    for (const pub of pubs) {
      if (!pub.externalId) continue;
      try {
        const raw = await this.instagram.postAnalytics(pub.externalId, pub.targetId || target);
        const count = (value: unknown) =>
          typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 2_147_483_647
            ? Math.round(value)
            : null;
        const measurements = {
          views: count(raw.views ?? raw.plays ?? raw.impressions),
          reach: count(raw.reach),
          reactions: count(raw.likes ?? raw.reactions),
          comments: count(raw.comments),
          shares: count(raw.shares),
          saves: count(raw.saves),
        };
        if (Object.values(measurements).every((value) => value === null)) {
          continue;
        }
        const publishedAt = pub.publishedAt ?? pub.createdAt;
        const observed =
          typeof raw.lastUpdated === 'string' && Number.isFinite(Date.parse(raw.lastUpdated))
            ? new Date(Math.max(Date.parse(raw.lastUpdated), +publishedAt))
            : new Date(Math.max(+now, +publishedAt));
        const snapshotKey = `zernio-instagram:${pub.id}:${hourBucket}`;
        await this.db.contentMetric.upsert({
          where: { snapshotKey },
          update: {
            ...measurements,
            capturedAt: observed,
            collectedAt: now,
          },
          create: {
            ...measurements,
            draftId: pub.draftId,
            publicationId: pub.id,
            platform: 'instagram',
            source: 'zernio-instagram',
            provenance: 'GET /v1/analytics platformAnalytics',
            capturedAt: observed,
            collectedAt: now,
            snapshotKey,
          },
        });
        out.postsUpdated++;
      } catch (error) {
        const msg = this.errorText(error);
        this.logger.warn(`Instagram Zernio analytics unavailable for ${pub.externalId}: ${msg}`);
        if (/402|403|plan|upgrade|addon|add-on|unavailable|disabled|not configured/i.test(msg)) {
          out.warning =
            'Zernio analitikasi joriy tarifda mavjud emas — har bir Instagram post yonidan ko‘rsatkichlarni qo‘lda kiritishingiz mumkin.';
          break;
        }
        if (!out.warning) {
          out.warning =
            'Instagram statistikasini Zernio orqali olish hozircha imkonsiz — qo‘lda kiritish mavjud.';
        }
      }
    }

    return out;
  }

  private async reconcileZernioPublishedPosts(target: string, brandName: string): Promise<number> {
    let added = 0;
    try {
      const remotePosts = await this.instagram.listPublishedPosts(target, 50);
      for (const remote of remotePosts) {
        const candidateIds = [remote.zernioPostId, remote.platformPostId].filter(
          (id): id is string => Boolean(id),
        );
        const existing = await this.db.publication.findFirst({
          where: {
            platform: 'instagram',
            externalId: { in: candidateIds },
          },
          select: { id: true, draftId: true },
        });
        if (existing) {
          if (remote.platformPostUrl && this.db.contentDraft?.findUnique && this.db.contentDraft?.update) {
            const draft = await this.db.contentDraft.findUnique({
              where: { id: existing.draftId },
              select: { sourceUrls: true },
            });
            if (draft && !draft.sourceUrls.includes(remote.platformPostUrl)) {
              await this.db.contentDraft.update({
                where: { id: existing.draftId },
                data: { sourceUrls: [remote.platformPostUrl, ...draft.sourceUrls] },
              });
            }
          }
          continue;
        }

        const firstLine = remote.content
          .split(/\r?\n/)
          .map((line) => line.trim())
          .find((line) => line.length > 0 && !line.startsWith('#'));
        const title = (
          firstLine ||
          (remote.format === 'reels' ? 'Instagram Reel' : 'Instagram Post')
        ).slice(0, 180);
        const copyRunId = `zernio-ig:${remote.zernioPostId}`;
        const draft = await this.db.contentDraft.upsert({
          where: { copyRunId },
          update: {
            ...(remote.platformPostUrl ? { sourceUrls: [remote.platformPostUrl] } : {}),
          },
          create: {
            copyRunId,
            topic: title,
            brand: brandName,
            format: remote.format,
            platform: 'instagram',
            text: remote.content || title,
            sourceUrls: remote.platformPostUrl ? [remote.platformPostUrl] : [],
            language: 'uz',
          },
          select: { id: true, revision: true },
        });

        await this.db.publication.upsert({
          where: {
            draftId_platform_targetId: {
              draftId: draft.id,
              platform: 'instagram',
              targetId: target,
            },
          },
          update: {
            externalId: remote.zernioPostId,
            status: 'PUBLISHED',
            publishedAt: remote.publishedAt,
          },
          create: {
            draftId: draft.id,
            draftRevision: draft.revision,
            platform: 'instagram',
            targetId: target,
            externalId: remote.zernioPostId,
            status: 'PUBLISHED',
            publishedAt: remote.publishedAt,
          },
        });
        added++;
      }
    } catch (error) {
      this.logger.warn(`Zernio published posts reconciliation skipped: ${this.errorText(error)}`);
    }
    return added;
  }

  private async backfillPublishedReels(target: string | null, brandName: string): Promise<number> {
    if (!this.db.officeInboxItem?.findMany) return 0;
    let count = 0;
    try {
      const plans = await this.db.officeInboxItem.findMany({
        where: { dedupeKey: { startsWith: 'instagram-daily-plan:' } },
        select: { dedupeKey: true, evidence: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 60,
      });
      for (const item of plans) {
        const evidence = item.evidence as Record<string, unknown> | null;
        if (!evidence || typeof evidence !== 'object') continue;
        const outcome = evidence.outcome;
        const externalId = typeof evidence.externalId === 'string' ? evidence.externalId.trim() : '';
        if ((outcome !== 'REEL_PUBLISHED' && outcome !== 'AUTO_POST_PUBLISHED') || !externalId) {
          continue;
        }
        const existing = await this.db.publication.findFirst({
          where: { platform: 'instagram', externalId },
          select: { id: true },
        });
        if (existing) continue;

        const dayKey =
          typeof evidence.dayKey === 'string'
            ? evidence.dayKey
            : item.dedupeKey.replace('instagram-daily-plan:', '');
        const idea = evidence.idea as Record<string, unknown> | undefined;
        const pack = evidence.pack as Record<string, unknown> | undefined;
        const title =
          (typeof idea?.title === 'string' && idea.title.trim()) ||
          `Instagram Reel (${dayKey})`;
        const text =
          (typeof pack?.instagramCaption === 'string' && pack.instagramCaption.trim()) ||
          (typeof idea?.hook === 'string' && idea.hook.trim()) ||
          title;
        const copyRunId = `instagram-reel:${dayKey}:${externalId.slice(0, 32)}`;
        const publishedAt =
          typeof evidence.updatedAt === 'string' && Number.isFinite(Date.parse(evidence.updatedAt))
            ? new Date(evidence.updatedAt)
            : item.createdAt;
        const targetId = target ?? 'instagram-reel';

        const draft = await this.db.contentDraft.upsert({
          where: { copyRunId },
          update: {},
          create: {
            copyRunId,
            topic: title.slice(0, 180),
            brand: brandName,
            format: outcome === 'REEL_PUBLISHED' ? 'reels' : 'image',
            platform: 'instagram',
            text,
            language: 'uz',
          },
          select: { id: true, revision: true },
        });

        await this.db.publication.upsert({
          where: {
            draftId_platform_targetId: {
              draftId: draft.id,
              platform: 'instagram',
              targetId,
            },
          },
          update: {
            externalId,
            status: 'PUBLISHED',
            publishedAt,
          },
          create: {
            draftId: draft.id,
            draftRevision: draft.revision,
            platform: 'instagram',
            targetId,
            externalId,
            status: 'PUBLISHED',
            publishedAt,
          },
        });
        count++;
      }
    } catch (error) {
      this.logger.warn(`Instagram Reel backfill skipped: ${this.errorText(error)}`);
    }
    return count;
  }

  private errorText(error: unknown): string {
    return error instanceof Error && error.message ? error.message : String(error);
  }
}
