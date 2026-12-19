import { channelSchedules } from '../operations/channel-schedules';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { localDay, localTime, ownerTimezone } from '../atlas-command/owner-intent';
import { AuditService } from '../audit/audit.service';
import { DatabaseService } from '../database/database.service';
import type { Prisma, PublicationAttempt } from '../generated/prisma/client';
import { AutonomyService } from './autonomy.service';
import {
  TelegramDeliveryRejected,
  type DeliveryResult,
  type PublicationPlatform,
} from './delivery';
import {
  CRITICAL_RISK_SQL_REGEX,
  MIN_PUBLISH_SPACING_MS,
  hasCriticalRisk,
} from './draft-eligibility';
import { InstagramService } from './instagram.service';
import {
  fitTelegramMediaCaption,
  PublicationMediaService,
} from './publication-media.service';
import { appendChannelFooter, hasChannelFooter } from './telegram-html';
import { TelegramService } from './telegram.service';

const ATTEMPT_LEASE_MS = 10 * 60_000;
const DAILY_WINDOW_MS = 24 * 60 * 60_000;

interface Intent {
  platform: PublicationPlatform;
  draftId: string;
  draftRevision: number;
  targetId: string;
  policyRevision?: number;
  ownerAtlas?: boolean;
  retryFrom?: { publicationId: string; attemptId: string };
}

function sanitizePublishError(error: unknown): string {
  const raw = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
  const single = raw.replace(/\s+/g, ' ').trim();
  if (/password|secret|bearer\s+[a-z0-9._-]+|authorization|api[_ -]?key|bot\d+:[a-z0-9_-]+/i.test(single)) {
    return error instanceof Error ? error.name : 'REDACTED_ERROR';
  }
  return single.slice(0, 200);
}

@Injectable()
export class PublishingService {
  private readonly logger = new Logger(PublishingService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly telegram: TelegramService,
    private readonly instagram: InstagramService,
    private readonly autonomy: AutonomyService,
    private readonly audit: AuditService,
    private readonly media: PublicationMediaService,
  ) {}

  draftHistory(draftId: string) {
    return this.db.publication.findMany({
      where: { draftId },
      orderBy: { createdAt: 'desc' },
      include: {
        attempts: {
          orderBy: { sequence: 'desc' },
          take: 1,
        },
      },
    });
  }

  publishTelegram(
    draftId: string,
    draftRevision: number,
    targetId: string,
    policyRevision?: number,
    ownerAtlas = false,
  ) {
    return this.publish({
      platform: 'telegram',
      draftId,
      draftRevision,
      targetId,
      policyRevision,
      ownerAtlas,
    });
  }

  publishInstagram(
    draftId: string,
    draftRevision: number,
    targetId: string,
    policyRevision?: number,
  ) {
    return this.publish({
      platform: 'instagram',
      draftId,
      draftRevision,
      targetId,
      policyRevision,
    });
  }

  async retry(publicationId: string, attemptId: string) {
    const publication = await this.find(publicationId);
    if (
      publication.platform !== 'telegram' &&
      publication.platform !== 'instagram'
    )
      throw new BadRequestException('Unsupported publication platform');
    return this.publish({
      platform: publication.platform,
      draftId: publication.draftId,
      draftRevision: publication.draftRevision,
      targetId: publication.targetId,
      retryFrom: { publicationId, attemptId },
    });
  }

  private async assertTarget(intent: Intent, tx: Prisma.TransactionClient) {
    const enabled =
      intent.platform === 'telegram'
        ? process.env.ENABLE_TELEGRAM_PUBLISHING
        : process.env.ENABLE_ZERNIO_PUBLISHING;
    if (enabled !== 'true') throw new ForbiddenException('Publishing disabled');
    const target =
      intent.platform === 'telegram'
        ? await this.telegram.getTarget(tx)
        : await this.instagram.getTarget(tx);
    if (target !== intent.targetId)
      throw new ConflictException('Publication target changed');
  }

  private async checkPermission(intent: Intent): Promise<string | null> {
    if (intent.platform === 'telegram') {
      const connection = await this.telegram.status();
      if (!connection.canPublish || connection.channelId !== intent.targetId)
        throw new ForbiddenException('Telegram permission unavailable');
      return connection.channelUsername ?? null;
    } else {
      const connection = await this.instagram.status();
      if (!connection.connected || connection.account?.id !== intent.targetId)
        throw new ForbiddenException('Instagram permission unavailable');
      return null;
    }
  }

  private async checkDraft(
    tx: Prisma.TransactionClient,
    intent: Intent,
    allowTextOnlyFallback = false,
  ) {
    const [draft] = await tx.$queryRaw<
      {
        revision: number;
        platform: string | null;
        hasImage: boolean;
        automaticHold: boolean;
        opportunityId: string | null;
        createdAt: Date;
        copyRunId: string;
        productionTaskId: string | null;
        copyRevision: number;
      }[]
    >`
      SELECT revision, platform, "automaticHold", "opportunityId", "createdAt", "copyRunId", "productionTaskId", "copyRevision", ("activeImageId" IS NOT NULL OR COALESCE(octet_length(image) > 0, false) OR "publishingTaskId" IS NOT NULL OR (("publishingTextOnly" OR ${allowTextOnlyFallback}) AND ${intent.platform} = 'telegram')) AS "hasImage" FROM "ContentDraft" WHERE id = ${intent.draftId} FOR UPDATE
    `;
    if (!draft) throw new NotFoundException('Draft not found');
    if (!draft.hasImage)
      throw new BadRequestException('Publication requires a draft with media');
    if (draft.revision !== intent.draftRevision)
      throw new ConflictException('Draft revision changed');
    if (draft.platform && draft.platform !== intent.platform)
      throw new BadRequestException('Draft platform mismatch');
    return draft;
  }

  async authorizeAutomaticDraft(
    tx: Prisma.TransactionClient,
    draft: Pick<
      Awaited<ReturnType<PublishingService['checkDraft']>>,
      | 'automaticHold'
      | 'opportunityId'
      | 'createdAt'
      | 'copyRunId'
      | 'productionTaskId'
      | 'copyRevision'
    >,
    now = new Date(),
  ) {
    if (draft.automaticHold)
      throw new ForbiddenException('Draft is held by the owner');
    const opportunity = draft.opportunityId
      ? await tx.contentOpportunity.findUnique({
          where: { id: draft.opportunityId },
          select: { brandId: true, startDate: true, endDate: true, urgent: true, risks: true, timezone: true },
        })
      : null;
    if (opportunity?.urgent || hasCriticalRisk(opportunity?.risks))
      throw new ForbiddenException('This opportunity requires owner review');
    let timezone = ownerTimezone();
    if (opportunity?.timezone) {
      try {
        new Intl.DateTimeFormat('en', { timeZone: opportunity.timezone });
        timezone = opportunity.timezone;
      } catch {
        // Older opportunity data may have an invalid timezone. Use the office calendar.
      }
    }
    const day = localDay(now, 0, timezone);
    if (
      draft.opportunityId &&
      (!opportunity || opportunity.startDate > day || opportunity.endDate < day)
    )
      throw new ForbiddenException('Draft opportunity expired');
    const run = await tx.agentRun.findUnique({
      where: { id: draft.copyRunId },
      select: { brandId: true },
    });
    const brandId = run?.brandId ?? opportunity?.brandId;
    if (!brandId) return;
    const settings = await tx.brandOffice.findUnique({ where: { brandId } });
    if (!settings) return;
    if (settings.mode !== 'AUTONOMOUS' || settings.paused)
      throw new ForbiddenException('Brand automatic publishing is disabled');
    if (draft.productionTaskId) {
      const review = await tx.workflowTask.findUnique({
        where: { id: draft.productionTaskId },
        select: { status: true },
      });
      if (review?.status !== 'COMPLETED')
        throw new ForbiddenException(
          'Brand automatic publishing requires completed editorial review',
        );
    }
    if (+draft.createdAt < +now - settings.freshnessDays * DAILY_WINDOW_MS)
      throw new ForbiddenException('Brand draft freshness window expired');
    return { ...settings, timezone };
  }

  private async authorize(
    tx: Prisma.TransactionClient,
    intent: Intent,
    expectedPolicyRevision = intent.policyRevision,
  ) {
    const policy = await this.autonomy.lock(tx);
    if (intent.ownerAtlas && (!policy.setupCompleted || policy.officePaused || !policy.setupChannels.includes(intent.platform)))
      throw new ForbiddenException('Atlas publishing is unavailable');
    if (policy.emergencyStop)
      throw new ForbiddenException('Emergency stop is active');
    await this.assertTarget(intent, tx);
    if (
      expectedPolicyRevision !== undefined &&
      policy.revision !== expectedPolicyRevision
    )
      throw new ConflictException('Publication policy changed');
    if (
      intent.policyRevision !== undefined &&
      (process.env.ENABLE_AUTONOMOUS_PUBLISHING !== 'true' ||
        policy.mode !== 'AUTONOMOUS' ||
        policy.officePaused ||
        !policy.autoPublish ||
        !policy.setupCompleted ||
        !policy.setupChannels.includes(intent.platform))
    )
      throw new ForbiddenException('Automatic publishing disabled');
    // Autonomous Telegram posts must ALWAYS publish with media (sendPhoto/sendVideo), never text-only sendMessage.
    const allowTextOnlyFallback = false;
    const draft = await this.checkDraft(tx, intent, allowTextOnlyFallback);
    if (intent.policyRevision === undefined)
      return { policy, allowTextOnlyFallback: false };
    await this.autonomy.assertAutomaticWindow(tx, new Date());
    const brand = await this.authorizeAutomaticDraft(tx, draft);
    if (
      !brand ||
      brand.brandId !== policy.setupBrandId ||
      !channelSchedules(policy, brand.channel).some(({ platform, targetId, times }) =>
        times.length > 0 && platform === intent.platform && targetId === intent.targetId)
    ) {
      throw new ForbiddenException(
        'Draft is outside the configured automatic publishing scope',
      );
    }
    return { policy, brand, allowTextOnlyFallback };
  }

  private async claim(intent: Intent) {
    await this.autonomy.getPolicy();
    return this.db.$transaction(async (tx) => {
      const { policy, brand, allowTextOnlyFallback } = await this.authorize(
        tx,
        intent,
      );
      await this.recoverExpired(tx);
      const key = {
        draftId: intent.draftId,
        platform: intent.platform,
        targetId: intent.targetId,
      };
      const existing = await tx.publication.findUnique({
        where: { draftId_platform_targetId: key },
        include: { attempts: { orderBy: { sequence: 'desc' }, take: 1 } },
      });
      if (existing && existing.draftRevision !== intent.draftRevision)
        throw new ConflictException(
          'Publication already belongs to another draft revision',
        );
      if (existing && !intent.retryFrom) return { publication: existing };
      if (intent.retryFrom) {
        const previous = existing?.attempts[0];
        if (
          existing?.id !== intent.retryFrom.publicationId ||
          existing.status !== 'FAILED' ||
          previous?.id !== intent.retryFrom.attemptId ||
          !previous.retryable
        ) {
          throw new ConflictException('Attempt cannot be retried');
        }
      }
      if (
        await tx.publicationAttempt.findFirst({
          where: { status: { in: ['PENDING', 'PUBLISHING'] } },
          select: { id: true },
        })
      )
        throw new ConflictException('A publication worker is already active');
      const now = new Date();
      const autonomous = intent.policyRevision !== undefined;
      if (
        autonomous &&
        brand &&
        intent.platform !== 'telegram' &&
        intent.platform !== 'instagram'
      ) {
        const timezone = brand.timezone ?? ownerTimezone();
        const start = localTime(localDay(now, 0, timezone), '00:00', timezone);
        const end = localTime(localDay(now, 1, timezone), '00:00', timezone);
        if (!start || !end) throw new ForbiddenException('Publication day could not be determined');
        const configuredSlots = channelSchedules(policy, brand.channel).find(
          ({ platform, targetId }) => platform === intent.platform && targetId === intent.targetId,
        )?.times.length ?? 0;
        const limit = Math.max(configuredSlots, Math.min(policy.dailyPostLimit, brand.dailyPostLimit));
        const [usage] = await tx.$queryRaw<Array<{ count: number }>>`
          SELECT COUNT(*)::int AS count
          FROM "Publication" p
          JOIN "ContentDraft" d ON d.id = p."draftId"
          JOIN "AgentRun" r ON r.id = d."copyRunId"
          WHERE p.platform = ${intent.platform} AND r."brandId" = ${brand.brandId}
            AND p.status = 'PUBLISHED'
            AND p."publishedAt" >= ${start}
            AND p."publishedAt" < ${end}
        `;
        if (usage.count >= limit) throw new ForbiddenException('Daily publication limit reached');
      }
      const publication = existing
        ? await tx.publication.update({
            where: { id: existing.id },
            data: { status: 'PENDING', externalId: null },
          })
        : await tx.publication.create({
            data: {
              ...key,
              draftRevision: intent.draftRevision,
              status: 'PENDING',
            },
          });
      const attempt = await tx.publicationAttempt.create({
        data: {
          publicationId: publication.id,
          sequence: (existing?.attempts[0]?.sequence ?? 0) + 1,
          policyRevision: policy.revision,
          autonomous: intent.policyRevision !== undefined,
          reservedAt: now,
          leaseExpiresAt: new Date(now.getTime() + ATTEMPT_LEASE_MS),
        },
      });
      await this.record(
        tx,
        attempt,
        'claimed',
        intent.retryFrom ? 'EXPLICIT_RETRY' : 'NEW_INTENT',
        attempt.autonomous ? 'system' : 'owner',
      );
      return { publication, attempt, allowTextOnlyFallback };
    });
  }

  private async publish(intent: Intent) {
    const { publication, attempt, allowTextOnlyFallback } =
      await this.claim(intent);
    if (!attempt) return publication;

    let dispatchStarted = false;
    try {
      const media = await this.media.prepare(
        intent.draftId,
        intent.platform,
        intent.draftRevision,
        Boolean(allowTextOnlyFallback),
        intent.targetId,
      );
      const resolvedChannelUsername = await this.checkPermission(intent);
      if (
        intent.platform === 'telegram' &&
        resolvedChannelUsername &&
        !hasChannelFooter(media.caption, resolvedChannelUsername)
      ) {
        media.caption =
          media.kind === 'text'
            ? appendChannelFooter(media.caption, resolvedChannelUsername)
            : fitTelegramMediaCaption(media.caption, [], 1024, resolvedChannelUsername);
      }
      let send = async (): Promise<DeliveryResult> => {
        const messages =
          media.kind === 'text'
            ? [await this.telegram.publishText(intent.targetId, media.caption)]
            : media.kind === 'video'
              ? [
                  await this.telegram.publishVideo(
                    intent.targetId,
                    media.caption,
                    media.video,
                  ),
                ]
              : media.images.length === 1
                ? [
                    await this.telegram.publishPhoto(
                      intent.targetId,
                      media.caption,
                      media.images[0],
                    ),
                  ]
                : await this.telegram.publishAlbum(
                    intent.targetId,
                    media.caption,
                    media.images,
                  );
        const expected = media.kind === 'images' ? media.images.length : 1;
        if (
          !Array.isArray(messages) ||
          messages.length !== expected ||
          messages.some(
            (message) =>
              String(message?.chat?.id) !== intent.targetId ||
              !Number.isSafeInteger(message?.message_id) ||
              message.message_id <= 0,
          ) ||
          new Set(messages.map((message) => message.message_id)).size !==
            expected
        )
          return {
            status: 'UNCERTAIN',
            reason: 'TELEGRAM_RECEIPT_UNCONFIRMED',
          };
        return {
          status: 'PUBLISHED',
          externalId: String(messages[0].message_id),
        };
      };
      if (intent.platform === 'instagram') {
        if (media.kind === 'text')
          throw new BadRequestException('Instagram requires media');
        const files =
          media.kind === 'video'
            ? [media.video]
            : await Promise.all(
                media.images.map(async (image) => {
                  const jpeg = await this.instagram.jpeg(image);
                  return new Blob([new Uint8Array(jpeg)], {
                    type: 'image/jpeg',
                  });
                }),
              );
        const items: { url: string; type: 'image' | 'video' }[] = [];
        for (const [index, file] of files.entries()) {
          const video = media.kind === 'video';
          const url = await this.instagram.uploadMedia(
            file,
            `${attempt.id}-${index}.${video ? 'mp4' : 'jpg'}`,
            (upload) => this.gate(intent, attempt, 'PENDING', upload),
          );
          items.push({ url, type: video ? 'video' : 'image' });
        }
        await this.checkPermission(intent);
        send = () =>
          this.instagram.publishMedia(
            intent.targetId,
            media.caption,
            items,
            attempt.id,
          );
      }

      await this.arm(intent, attempt);
      const result = await this.gate(intent, attempt, 'PUBLISHING', () => {
        dispatchStarted = true;
        return send();
      });
      const completed = await this.complete(attempt, result, result.status === 'FAILED');
      if (result.status === 'PUBLISHED') {
        await this.markMatchingTodaySlotPublished(intent.platform, intent.draftId).catch(() => undefined);
      }
      return completed;
    } catch (error) {
      if (!dispatchStarted) {
        const detail = sanitizePublishError(error);
        this.logger.warn(
          `Publish blocked before submission (draft=${intent.draftId}, platform=${intent.platform}): ${detail}`,
        );
        const failed = await this.complete(
          attempt,
          {
            status: 'FAILED',
            reason: 'BLOCKED_BEFORE_SUBMISSION',
          },
          true,
          true,
          detail,
        );
        if (
          error instanceof BadRequestException ||
          error instanceof ConflictException ||
          error instanceof ForbiddenException
        )
          throw error;
        return failed;
      }
      if (error instanceof TelegramDeliveryRejected)
        return this.complete(
          attempt,
          { status: 'FAILED', reason: 'TELEGRAM_REJECTED' },
          true,
        );
      return this.complete(attempt, {
        status: 'UNCERTAIN',
        reason: 'PROVIDER_OUTCOME_UNKNOWN',
      });
    }
  }

  private async arm(intent: Intent, attempt: PublicationAttempt) {
    await this.db.$transaction(async (tx) => {
      await this.authorize(tx, intent, attempt.policyRevision);
      const now = new Date();
      const updated = await tx.publicationAttempt.updateMany({
        where: {
          id: attempt.id,
          status: 'PENDING',
          leaseExpiresAt: { gt: now },
        },
        data: { status: 'PUBLISHING', submittedAt: now },
      });
      if (updated.count !== 1)
        throw new ConflictException('Publication lease expired');
      await tx.publication.update({
        where: { id: attempt.publicationId },
        data: { status: 'PUBLISHING' },
      });
      await this.record(tx, attempt, 'armed', 'DISPATCH_ARMED');
    });
  }

  private async gate<T>(
    intent: Intent,
    attempt: PublicationAttempt,
    status: 'PENDING' | 'PUBLISHING',
    send: () => Promise<T>,
  ): Promise<T> {
    // The durable marker precedes dispatch. Start the request while policy and
    // draft are locked, and release the locks without waiting on the provider.
    const { response } = await this.db.$transaction(async (tx) => {
      await this.authorize(tx, intent, attempt.policyRevision);
      const active = await tx.publicationAttempt.findFirst({
        where: { id: attempt.id, status, leaseExpiresAt: { gt: new Date() } },
        select: { id: true },
      });
      if (!active) throw new ConflictException('Publication lease expired');
      await this.assertTarget(intent, tx);
      const response = send().then(
        (value) => ({ ok: true as const, value }),
        (error: unknown) => ({ ok: false as const, error }),
      );
      return { response };
    });
    const result = await response;
    if (!result.ok) throw result.error;
    return result.value;
  }

  async recover() {
    await this.autonomy.getPolicy();
    return this.db.$transaction(async (tx) => {
      await this.autonomy.lock(tx);
      await this.recoverExpired(tx);
    });
  }

  private async recoverExpired(tx: Prisma.TransactionClient) {
    const stale = await tx.publicationAttempt.findMany({
      where: {
        status: { in: ['PENDING', 'PUBLISHING'] },
        leaseExpiresAt: { lte: new Date() },
      },
    });
    for (const attempt of stale) {
      await this.finish(
        tx,
        attempt,
        attempt.status === 'PENDING'
          ? { status: 'FAILED', reason: 'LEASE_EXPIRED_BEFORE_SUBMISSION' }
          : { status: 'UNCERTAIN', reason: 'LEASE_EXPIRED_AFTER_ARMING' },
        attempt.status === 'PENDING',
        attempt.status === 'PENDING',
      );
    }
  }

  private async markMatchingTodaySlotPublished(platform: string, draftId: string) {
    if (!this.db.scheduledPublicationSlot?.findFirst) return;
    const now = new Date();
    const tz = ownerTimezone();
    const day = localDay(now, 0, tz);
    const startOfDay = localTime(day, '00:00', tz) ?? new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const endOfDay = localTime(localDay(now, 1, tz), '00:00', tz) ?? new Date(+startOfDay + 86_400_000);

    // 1. Update an existing WAITING/CLAIMED slot for today (preferring one already pinned to draftId)
    const existing =
      (await this.db.scheduledPublicationSlot.findFirst({
        where: { platform, draftId, scheduledAt: { gte: startOfDay, lt: endOfDay }, status: { not: 'PUBLISHED' } },
        orderBy: { scheduledAt: 'asc' },
        select: { id: true },
      })) ??
      (await this.db.scheduledPublicationSlot.findFirst({
        where: { platform, status: { in: ['WAITING', 'CLAIMED'] }, scheduledAt: { gte: startOfDay, lt: endOfDay } },
        orderBy: { scheduledAt: 'asc' },
        select: { id: true },
      }));
    if (existing) {
      await this.db.scheduledPublicationSlot.update({
        where: { id: existing.id },
        data: { status: 'PUBLISHED', draftId },
      });
      return;
    }

    // 2. If no slot row exists yet (e.g. manual publish before scheduler tick), mark the next due configured slot PUBLISHED
    const policy = this.db.automationPolicy?.findUnique
      ? await this.db.automationPolicy.findUnique({ where: { id: 'owner' } })
      : null;
    if (!policy?.setupBrandId) return;
    const schedule = channelSchedules(policy).find((s) => s.platform === platform);
    if (!schedule?.times.length) return;
    const todaySlots = await this.db.scheduledPublicationSlot.findMany({
      where: { brandId: policy.setupBrandId, platform, scheduledAt: { gte: startOfDay, lt: endOfDay } },
      select: { id: true },
    });
    const taken = new Set(todaySlots.map((s) => s.id));
    for (const clock of schedule.times) {
      const slotId = `${policy.setupBrandId}:${platform}:${day}:${clock}`;
      if (taken.has(slotId)) continue;
      const at = localTime(day, clock, tz);
      if (!at) continue;
      await this.db.scheduledPublicationSlot.createMany({
        data: [{ id: slotId, brandId: policy.setupBrandId, platform, scheduledAt: at, status: 'PUBLISHED', draftId }],
        skipDuplicates: true,
      });
      return;
    }
  }

  private complete(
    attempt: PublicationAttempt,
    result: DeliveryResult,
    retryable = false,
    releaseSlot = false,
    detail?: string,
  ) {
    return this.db.$transaction((tx) =>
      this.finish(tx, attempt, result, retryable, releaseSlot, detail),
    );
  }

  private async finish(
    tx: Prisma.TransactionClient,
    attempt: PublicationAttempt,
    result: DeliveryResult,
    retryable: boolean,
    releaseSlot = false,
    detail?: string,
  ) {
    const now = new Date();
    const reason =
      result.status === 'PUBLISHED' ? 'PROVIDER_CONFIRMED' : result.reason;
    const updated = await tx.publicationAttempt.updateMany({
      where: {
        id: attempt.id,
        status:
          attempt.status === 'UNCERTAIN'
            ? 'UNCERTAIN'
            : { in: ['PENDING', 'PUBLISHING'] },
      },
      data: {
        status: result.status,
        reason,
        retryable,
        externalId: result.externalId,
        completedAt: now,
        leaseExpiresAt: null,
        ...(releaseSlot ? { reservedAt: null, submittedAt: null } : {}),
      },
    });
    if (updated.count === 1) {
      await tx.publication.update({
        where: { id: attempt.publicationId },
        data: {
          status: result.status,
          externalId: result.externalId,
          publishedAt: result.status === 'PUBLISHED' ? now : undefined,
        },
      });
      await this.record(
        tx,
        attempt,
        result.status.toLowerCase(),
        reason,
        attempt.status === 'UNCERTAIN' ? 'owner' : 'system',
        detail,
      );
    }
    return tx.publication.findUniqueOrThrow({
      where: { id: attempt.publicationId },
      include: { attempts: { orderBy: { sequence: 'desc' }, take: 1 } },
    });
  }

  async reconcile(id: string, confirmedTelegramMessageId?: string) {
    const publication = await this.find(id);
    if (publication.status !== 'UNCERTAIN')
      throw new ConflictException(
        'Publication does not require reconciliation',
      );

    const attempt = publication.attempts[0];
    let result: DeliveryResult;
    if (publication.platform === 'telegram') {
      if (!confirmedTelegramMessageId)
        throw new BadRequestException(
          'Verify the channel and provide the delivered message ID',
        );
      result = { status: 'PUBLISHED', externalId: confirmedTelegramMessageId };
    } else {
      if (confirmedTelegramMessageId)
        throw new BadRequestException(
          'A Telegram receipt is not valid for Instagram',
        );
      if (publication.platform !== 'instagram')
        throw new BadRequestException('Unsupported publication platform');
      result = await this.instagram.reconcile(
        publication.targetId,
        publication.externalId ?? undefined,
        attempt?.id,
      );
      if (
        result.status === 'UNCERTAIN' &&
        (!result.externalId || result.externalId === publication.externalId)
      )
        return publication;
    }

    if (attempt && publication.platform !== 'telegram') {
      const completed = await this.complete(attempt, result, result.status === 'FAILED');
      if (result.status === 'PUBLISHED') {
        await this.markMatchingTodaySlotPublished(publication.platform, publication.draftId).catch(() => undefined);
      }
      return completed;
    }
    return this.db.$transaction(async (tx) => {
      const now = new Date();
      const where = { id, status: 'UNCERTAIN' as const };
      const updated = await tx.publication.updateMany({
        where,
        data: {
          status: result.status,
          externalId: result.externalId,
          publishedAt: result.status === 'PUBLISHED' ? now : undefined,
        },
      });
      if (updated.count !== 1)
        throw new ConflictException('Publication already reconciled');
      if (attempt) {
        await tx.publicationAttempt.update({
          where: { id: attempt.id },
          data: {
            status: result.status,
            externalId: result.externalId,
            reason: 'OWNER_VERIFIED_TELEGRAM_RECEIPT',
            completedAt: now,
          },
        });
      }
      await this.audit.record(tx, {
        actor: 'owner',
        action: 'publishing.reconciled',
        targetId: id,
        details: {
          status: result.status,
          method:
            publication.platform === 'telegram'
              ? 'owner_verified_receipt'
              : 'zernio_lookup',
        },
      });
      return tx.publication.findUniqueOrThrow({ where: { id } });
    });
  }

  private record(
    tx: Prisma.TransactionClient,
    attempt: PublicationAttempt,
    event: string,
    reason: string,
    actor: 'owner' | 'system' = 'system',
    detail?: string,
  ) {
    return this.audit.record(tx, {
      actor,
      action: `publishing.attempt.${event}`,
      targetId: attempt.publicationId,
      details: {
        attemptId: attempt.id,
        policyRevision: attempt.policyRevision,
        reason,
        ...(detail ? { detail } : {}),
      },
    });
  }

  private async find(id: string) {
    const publication = await this.db.publication.findUnique({
      where: { id },
      include: { attempts: { orderBy: { sequence: 'desc' }, take: 1 } },
    });
    if (!publication) throw new NotFoundException('Publication not found');
    return publication;
  }

  async diagnostics(now = new Date()) {
    const env = {
      ENABLE_LOCAL_SCHEDULER: process.env.ENABLE_LOCAL_SCHEDULER === 'true',
      ENABLE_AUTONOMOUS_PUBLISHING:
        process.env.ENABLE_AUTONOMOUS_PUBLISHING === 'true',
      ENABLE_TELEGRAM_PUBLISHING:
        process.env.ENABLE_TELEGRAM_PUBLISHING === 'true',
      ENABLE_ZERNIO_PUBLISHING: process.env.ENABLE_ZERNIO_PUBLISHING === 'true',
    };
    const policy = await this.db.automationPolicy.findUnique({
      where: { id: 'owner' },
    });
    const office = policy?.setupBrandId
      ? await this.db.brandOffice.findUnique({
          where: { brandId: policy.setupBrandId },
        })
      : null;

    const blockers: string[] = [];
    if (!env.ENABLE_LOCAL_SCHEDULER)
      blockers.push('ENABLE_LOCAL_SCHEDULER is not true');
    if (!env.ENABLE_AUTONOMOUS_PUBLISHING)
      blockers.push('ENABLE_AUTONOMOUS_PUBLISHING is not true');
    if (!policy) {
      blockers.push('AutomationPolicy is missing');
    } else {
      if (!policy.setupCompleted) blockers.push('Workspace setup is not completed');
      if (policy.officePaused) blockers.push('Office is paused');
      if (policy.emergencyStop) blockers.push('Emergency stop is active');
      if (policy.mode !== 'AUTONOMOUS')
        blockers.push(`Policy mode is ${policy.mode} (requires AUTONOMOUS)`);
      if (!policy.autoPublish) blockers.push('Auto-publish is disabled in policy');
      if (!policy.setupBrandId) blockers.push('No setup brand selected');
    }
    if (policy?.setupBrandId && !office) {
      blockers.push('BrandOffice record is missing for setup brand');
    } else if (office) {
      if (office.paused) blockers.push('Brand office is paused');
      if (office.mode !== 'AUTONOMOUS')
        blockers.push(`Brand office mode is ${office.mode} (requires AUTONOMOUS)`);
    }

    const schedules = policy ? channelSchedules(policy, office?.channel) : [];
    const activeSchedules = schedules.filter((s) => s.times.length > 0);
    if (policy?.setupCompleted && !activeSchedules.length) {
      blockers.push('No channel publication schedules configured');
    }
    for (const schedule of activeSchedules) {
      if (schedule.platform === 'telegram' && !env.ENABLE_TELEGRAM_PUBLISHING) {
        blockers.push('ENABLE_TELEGRAM_PUBLISHING is not true');
      }
      if (schedule.platform === 'instagram' && !env.ENABLE_ZERNIO_PUBLISHING) {
        blockers.push('ENABLE_ZERNIO_PUBLISHING is not true');
      }
    }

    const timezone = ownerTimezone();
    const today = localDay(now, 0, timezone);
    const tomorrow = localDay(now, 1, timezone);
    const brandId = policy?.setupBrandId ?? null;
    const candidateSlots = activeSchedules.flatMap(({ platform, times, targetId }) =>
      [today, tomorrow].flatMap((day) =>
        times.flatMap((clock) => {
          const at = localTime(day, clock, timezone);
          if (!at) return [];
          if (day !== today && +at <= +now) return [];
          return [
            {
              id: brandId ? `${brandId}:${platform}:${day}:${clock}` : `${platform}:${day}:${clock}`,
              platform,
              clock,
              scheduledAt: at,
              targetId,
            },
          ];
        }),
      ),
    );
    candidateSlots.sort((a, b) => +a.scheduledAt - +b.scheduledAt);
    const upcoming = candidateSlots.slice(0, 8);
    const existingSlots =
      brandId && upcoming.length
        ? await this.db.scheduledPublicationSlot.findMany({
            where: { id: { in: upcoming.map((s) => s.id) } },
            select: { id: true, status: true },
          })
        : [];
    const statusById = new Map(existingSlots.map((s) => [s.id, s.status]));

    const readyDrafts: Record<
      PublicationPlatform,
      { eligible: number; totalUnpublished: number }
    > = {
      telegram: { eligible: 0, totalUnpublished: 0 },
      instagram: { eligible: 0, totalUnpublished: 0 },
    };

    if (brandId && office && policy) {
      const since = new Date(+now - office.freshnessDays * DAILY_WINDOW_MS);
      for (const platform of ['telegram', 'instagram'] as const) {
        const allowTextFallback =
          platform === 'telegram' && Boolean(policy.setupAllowTextOnly);
        const [counts] = await this.db.$queryRaw<
          Array<{ eligible: number; totalUnpublished: number }>
        >`
          SELECT
            COUNT(*)::int AS "totalUnpublished",
            COUNT(*) FILTER (
              WHERE NOT d."automaticHold"
                AND (d."productionTaskId" IS NULL OR t.status = 'COMPLETED')
                AND (
                  o.id IS NULL
                  OR (
                    o."brandId" = ${brandId}
                    AND NOT o.urgent
                    AND NOT EXISTS (
                      SELECT 1 FROM unnest(COALESCE(o.risks, ARRAY[]::text[])) AS rk
                      WHERE rk ~* ${CRITICAL_RISK_SQL_REGEX}
                    )
                    AND o."startDate" <= ${today}
                    AND o."endDate" >= ${today}
                  )
                )
                AND (
                  COALESCE(d."recommendedMedia", lower(COALESCE(o.format, d.format))) NOT IN ('carousel', 'video', 'reels')
                  OR d."publishingTaskId" IS NOT NULL
                )
                AND d."createdAt" >= ${since}
                AND (
                  d."activeImageId" IS NOT NULL
                  OR COALESCE(octet_length(d.image) > 0, false)
                  OR d."publishingTaskId" IS NOT NULL
                  OR (d."publishingTextOnly" AND ${platform} = 'telegram')
                  OR ${allowTextFallback}
                )
            )::int AS eligible
          FROM "ContentDraft" d
          JOIN "AgentRun" r ON r.id = d."copyRunId"
          LEFT JOIN "ContentOpportunity" o ON o.id = d."opportunityId"
          LEFT JOIN "WorkflowTask" t ON t.id = d."productionTaskId"
          WHERE r."brandId" = ${brandId}
            AND d.platform = ${platform}
            AND NOT EXISTS (SELECT 1 FROM "Publication" p WHERE p."draftId" = d.id)
        `;
        if (counts) {
          readyDrafts[platform] = {
            eligible: counts.eligible,
            totalUnpublished: counts.totalUnpublished,
          };
        }
      }
      for (const schedule of activeSchedules) {
        if (readyDrafts[schedule.platform].eligible === 0) {
          blockers.push(`No eligible ready drafts for ${schedule.platform}`);
        }
      }
    }

    return {
      checkedAt: now.toISOString(),
      sameDayCatchUp: true,
      minPublishSpacingMinutes: MIN_PUBLISH_SPACING_MS / 60_000,
      blockers,
      env,
      policy: policy
        ? {
            setupCompleted: policy.setupCompleted,
            officePaused: policy.officePaused,
            emergencyStop: policy.emergencyStop,
            mode: policy.mode,
            autoPublish: policy.autoPublish,
            setupAutoRender: policy.setupAutoRender,
            setupAllowTextOnly: policy.setupAllowTextOnly,
            setupBrandId: policy.setupBrandId,
            setupChannels: policy.setupChannels,
            dailyPostLimit: policy.dailyPostLimit,
          }
        : null,
      brandOffice: office
        ? {
            brandId: office.brandId,
            paused: office.paused,
            mode: office.mode,
            freshnessDays: office.freshnessDays,
            dailyPostLimit: office.dailyPostLimit,
          }
        : null,
      nextSlots: upcoming.map((slot) => ({
        platform: slot.platform,
        clock: slot.clock,
        scheduledAt: slot.scheduledAt.toISOString(),
        targetId: slot.targetId,
        status:
          statusById.get(slot.id) ??
          (+slot.scheduledAt <= +now ? 'DUE' : 'PLANNED'),
      })),
      readyDrafts,
    };
  }

  list() {
    return this.db.publication.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: { attempts: { orderBy: { sequence: 'desc' }, take: 10 } },
    });
  }
}
