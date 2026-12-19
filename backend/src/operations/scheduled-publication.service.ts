import { channelSchedules } from './channel-schedules';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { DraftImageService } from '../creative/draft-image.service';
import { PublishingService } from '../publishing/publishing.service';
import {
  CRITICAL_RISK_SQL_REGEX,
  MIN_PUBLISH_SPACING_MS,
  isTransientNetworkError,
} from '../publishing/draft-eligibility';
import { localDay, localTime, ownerTimezone } from '../atlas-command/owner-intent';

const CATCHUP_SPACING_MS = 5 * 60_000;

@Injectable()
export class ScheduledPublicationService {
  private readonly logger = new Logger(ScheduledPublicationService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly publishing: PublishingService,
    @Optional() private readonly draftImages?: DraftImageService,
  ) {}

  private errorMessage(error: unknown): string {
    if (error instanceof Error && error.message) return error.message;
    return String(error);
  }

  private async expirePreviousDayWaitingSlots(brandId: string, startOfToday: Date) {
    const expired = await this.db.scheduledPublicationSlot.findMany({
      where: { brandId, status: 'WAITING', scheduledAt: { lt: startOfToday } },
      select: { id: true, platform: true },
    });
    for (const slot of expired) {
      const updated = await this.db.scheduledPublicationSlot.updateMany({
        where: { id: slot.id, status: 'WAITING' },
        data: { status: 'SKIPPED' },
      });
      if (!updated.count) continue;
      const clock = slot.id.slice(slot.id.lastIndexOf(':') - 2);
      const message =
        'Kecha/oldingi kun sloti uchun nashr amalga oshmadi va kun tugagani sababli o‘tkazib yuborildi (eski kun postlari avtomatik chiqarilmaydi).';
      this.logger.warn(`Previous-day scheduled slot expired as SKIPPED: ${slot.id}`);
      await this.db.officeInboxItem.upsert({
        where: { dedupeKey: `scheduled-post:${slot.id}` },
        update: { message },
        create: {
          dedupeKey: `scheduled-post:${slot.id}`,
          kind: 'issue',
          priority: 'medium',
          title: `${slot.platform}: ${clock}`,
          message,
          origin: 'Publisher',
          nextAction: 'Content sahifasini va Publishing diagnostics bo‘limini tekshiring.',
        },
      });
    }
  }

  private async lastPublishedAt(
    platform: string,
    cache: Map<string, number>,
  ): Promise<number> {
    const cached = cache.get(platform);
    if (cached !== undefined) return cached;
    const latest = await this.db.publication.findFirst({
      where: { platform, status: 'PUBLISHED', publishedAt: { not: null } },
      orderBy: { publishedAt: 'desc' },
      select: { publishedAt: true },
    });
    const timestamp = latest?.publishedAt ? +latest.publishedAt : 0;
    cache.set(platform, timestamp);
    return timestamp;
  }

  async tick(now = new Date()) {
    if (process.env.ENABLE_LOCAL_SCHEDULER !== 'true' || process.env.ENABLE_AUTONOMOUS_PUBLISHING !== 'true') return;
    const policy = await this.db.automationPolicy.findUnique({ where: { id: 'owner' } });
    if (!policy?.setupCompleted || policy.officePaused || policy.emergencyStop || policy.mode !== 'AUTONOMOUS' || !policy.autoPublish || !policy.setupBrandId) return;
    const brandId = policy.setupBrandId;
    const office = await this.db.brandOffice.findUnique({ where: { brandId } });
    if (!office || office.paused || office.mode !== 'AUTONOMOUS') return;

    const timezone = ownerTimezone();
    const day = localDay(now, 0, timezone);
    const startOfToday =
      localTime(day, '00:00', timezone) ??
      new Date(now.getFullYear(), now.getMonth(), now.getDate());

    await this.expirePreviousDayWaitingSlots(brandId, startOfToday);

    // Same-day catch-up: any slot scheduled for TODAY at or before `now` stays eligible.
    const due = channelSchedules(policy, office.channel)
      .flatMap(({ platform, times, targetId }) => times.map((clock) => ({
        platform, targetId, clock, at: localTime(day, clock, timezone),
      })))
      .filter((item) => item.at && +item.at <= +now)
      .sort((a, b) => +a.at! - +b.at!);

    const lastPublishedCache = new Map<string, number>();
    const publishedCatchupPlatforms = new Set<string>();

    for (const slot of due) {
      if (!slot.at) continue;
      const { platform, targetId } = slot;
      const id = `${brandId}:${platform}:${day}:${slot.clock}`;
      const isMissedCatchup = +now - +slot.at >= CATCHUP_SPACING_MS;

      if (isMissedCatchup && publishedCatchupPlatforms.has(platform)) {
        // Publish at most 1 missed catch-up slot per platform per tick so multiple missed posts never flood the channel.
        await this.db.scheduledPublicationSlot.createMany({
          data: [{ id, brandId, platform, scheduledAt: slot.at, status: 'WAITING' }],
          skipDuplicates: true,
        });
        continue;
      }

      const requiredSpacingMs = isMissedCatchup ? CATCHUP_SPACING_MS : MIN_PUBLISH_SPACING_MS;
      const lastAt = await this.lastPublishedAt(platform, lastPublishedCache);
      if (lastAt > 0 && +now - lastAt < requiredSpacingMs) {
        // Defer without locking so the slot retries once spacing passes.
        await this.db.scheduledPublicationSlot.createMany({
          data: [{ id, brandId, platform, scheduledAt: slot.at, status: 'WAITING' }],
          skipDuplicates: true,
        });
        continue;
      }

      const claimed = await this.db.scheduledPublicationSlot.createMany({
        data: [{ id, brandId, platform, scheduledAt: slot.at, status: 'CLAIMED' }], skipDuplicates: true,
      });
      if (!claimed.count) {
        const reclaimed = await this.db.scheduledPublicationSlot.updateMany({
          where: { id, status: 'WAITING' },
          data: { status: 'CLAIMED' },
        });
        if (!reclaimed.count) continue;
      }

      let status = 'WAITING';
      let draftId: string | undefined;
      let failureReason: string | undefined;
      let transientFailure = false;
      try {
        // Check if owner explicitly pinned a draft to this slot
        const existingSlot = this.db.scheduledPublicationSlot?.findUnique
          ? await this.db.scheduledPublicationSlot.findUnique({
              where: { id },
              select: { draftId: true },
            })
          : null;
        let draft:
          | {
              id: string;
              revision: number;
              activeImageId?: string | null;
              hasImage?: boolean;
              publishingTextOnly?: boolean;
              publishingTaskId?: string | null;
            }
          | undefined;

        if (existingSlot?.draftId && this.db.contentDraft?.findUnique) {
          const pinned = await this.db.contentDraft.findUnique({
            where: { id: existingSlot.draftId },
            select: {
              id: true,
              revision: true,
              platform: true,
              automaticHold: true,
              activeImageId: true,
              image: true,
              publishingTextOnly: true,
              publishingTaskId: true,
            },
          });
          const alreadyPublished =
            pinned && this.db.publication?.findFirst
              ? await this.db.publication.findFirst({
                  where: { draftId: pinned.id, status: 'PUBLISHED' },
                  select: { id: true },
                })
              : null;
          if (pinned && pinned.platform === platform && !pinned.automaticHold && !alreadyPublished) {
            draft = {
              id: pinned.id,
              revision: pinned.revision,
              activeImageId: pinned.activeImageId,
              hasImage: Boolean(pinned.image?.length),
              publishingTextOnly: pinned.publishingTextOnly,
              publishingTaskId: pinned.publishingTaskId,
            };
          }
        }

        if (!draft) {
          const since = new Date(+now - office.freshnessDays * 86400000);
          const allowTextFallback = platform === 'telegram' && Boolean(policy.setupAllowTextOnly);
          const [selected] = await this.db.$queryRaw<
            Array<{
              id: string;
              revision: number;
              activeImageId?: string | null;
              hasImage?: boolean;
              publishingTextOnly?: boolean;
              publishingTaskId?: string | null;
            }>
          >`
            SELECT d.id, d.revision, d."activeImageId",
              COALESCE(octet_length(d.image) > 0, false) AS "hasImage",
              d."publishingTextOnly", d."publishingTaskId"
            FROM "ContentDraft" d
            JOIN "AgentRun" r ON r.id = d."copyRunId"
            LEFT JOIN "ContentOpportunity" o ON o.id = d."opportunityId"
            LEFT JOIN "WorkflowTask" t ON t.id = d."productionTaskId"
            WHERE r."brandId" = ${brandId}
              AND d.platform = ${platform}
              AND NOT d."automaticHold"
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
                  AND o."startDate" <= ${day}
                  AND o."endDate" >= ${day}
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
              AND NOT EXISTS (SELECT 1 FROM "Publication" p WHERE p."draftId" = d.id)
            ORDER BY
              (d."productionTaskId" IS NOT NULL) DESC,
              (
                d."activeImageId" IS NOT NULL
                OR COALESCE(octet_length(d.image) > 0, false)
                OR d."publishingTaskId" IS NOT NULL
                OR d."publishingTextOnly"
              ) DESC,
              d."createdAt" ASC
            LIMIT 1
          `;
          draft = selected;
        }
        if (draft) {
          draftId = draft.id;
          let publishRevision = draft.revision;
          let hasAttachedMedia = Boolean(
            draft.activeImageId || draft.hasImage || draft.publishingTaskId,
          );
          // Autonomous Telegram posts MUST ALWAYS publish with a photo/video (Real-Media-First + Variant A Pro-Edit -> 35mm FLUX.1 fallback).
          if (platform === 'telegram' && (!hasAttachedMedia || draft.publishingTextOnly) && this.draftImages) {
            try {
              const prepResult = await this.draftImages.prepareRealFirst(draft.id);
              if (draft.publishingTextOnly && this.db.contentDraft?.updateMany) {
                await this.db.contentDraft.updateMany({
                  where: { id: draft.id, publishingTextOnly: true },
                  data: { publishingTextOnly: false, revision: { increment: 1 } },
                });
              }
              if (this.db.contentDraft?.findUnique) {
                const refreshed = await this.db.contentDraft.findUnique({
                  where: { id: draft.id },
                  select: { revision: true, activeImageId: true, image: true, publishingTaskId: true },
                });
                if (refreshed?.revision) publishRevision = refreshed.revision;
                hasAttachedMedia = Boolean(
                  refreshed?.activeImageId ||
                    refreshed?.image?.length ||
                    refreshed?.publishingTaskId ||
                    prepResult,
                );
              } else {
                hasAttachedMedia = Boolean(prepResult?.asset ?? true);
              }
            } catch (mediaErr) {
              this.logger.warn(
                `Mandatory real_first media prep failed before scheduled Telegram publish (${draft.id}): ${this.errorMessage(mediaErr)}`,
              );
              hasAttachedMedia = false;
            }
            if (!hasAttachedMedia) {
              transientFailure = true;
              status = 'WAITING';
              draftId = undefined;
              this.logger.warn(
                `Scheduled Telegram publication ${id} deferred: no image/video attached after real_first + FLUX.1 fallback (blocking text-only sendMessage).`,
              );
              continue;
            }
          }
          const result = platform === 'telegram'
            ? await this.publishing.publishTelegram(draft.id, publishRevision, targetId, policy.revision)
            : await this.publishing.publishInstagram(draft.id, publishRevision, targetId, policy.revision);
          status = result.status;
          if (status === 'PUBLISHED') {
            lastPublishedCache.set(platform, +now);
            if (isMissedCatchup) publishedCatchupPlatforms.add(platform);
          } else {
            const attemptReason = 'attempts' in result && Array.isArray(result.attempts)
              ? (result.attempts[0] as { reason?: string | null } | undefined)?.reason
              : undefined;
            if (attemptReason && isTransientNetworkError(new Error(attemptReason))) {
              transientFailure = true;
              status = 'WAITING';
              draftId = undefined;
              this.logger.warn(
                `Scheduled publication ${id} deferred after transient delivery error: ${attemptReason}`,
              );
            } else {
              failureReason = attemptReason ? `${status}: ${attemptReason}` : `Nashr holati: ${status}`;
              this.logger.warn(`Scheduled publication ${id} finished with ${failureReason}`);
            }
          }
        } else {
          status = 'WAITING';
        }
      } catch (error) {
        failureReason = this.errorMessage(error);
        if (isTransientNetworkError(error)) {
          transientFailure = true;
          status = 'WAITING';
          draftId = undefined;
          this.logger.warn(
            `Scheduled publication deferred due to transient network error for ${id}: ${failureReason}`,
          );
        } else {
          this.logger.error(
            `Scheduled publication failed for ${id} (draft=${draftId ?? 'none'}): ${failureReason}`,
            error instanceof Error ? error.stack : undefined,
          );
          status = 'REVIEW_REQUIRED';
        }
      } finally {
        await this.db.scheduledPublicationSlot.update({ where: { id }, data: { status, draftId } });
      }
      if (status !== 'PUBLISHED' && status !== 'WAITING' && !transientFailure) {
        const message = failureReason
          ? `Nashr amalga oshmadi: ${failureReason}`
          : 'Nashr natijasini tekshirish kerak.';
        await this.db.officeInboxItem.upsert({
          where: { dedupeKey: `scheduled-post:${id}` },
          update: { message, reference: draftId },
          create: {
            dedupeKey: `scheduled-post:${id}`, kind: 'issue', priority: 'high',
            title: `${platform}: ${slot.clock}`,
            message,
            origin: 'Publisher', reference: draftId, nextAction: 'Content sahifasini tekshiring.',
          },
        });
      }
    }
  }
}
