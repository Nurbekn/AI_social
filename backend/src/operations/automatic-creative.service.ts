import { channelSchedules } from './channel-schedules';
import { Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import { DraftImageService } from '../creative/draft-image.service';
import { localDay } from '../atlas-command/owner-intent';

@Injectable()
export class AutomaticCreativeService {
  private readonly logger = new Logger(AutomaticCreativeService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly images: DraftImageService,
  ) {}

  async tick(now = new Date()) {
    if (process.env.ENABLE_LOCAL_SCHEDULER !== 'true') return;
    const policy = await this.db.automationPolicy.findUnique({ where: { id: 'owner' } });
    if (
      !policy?.setupCompleted || !policy.setupAutoRender || policy.officePaused ||
      policy.emergencyStop || !policy.setupBrandId
    ) return;
    const brandId = policy.setupBrandId;
    const office = await this.db.brandOffice.findUnique({ where: { brandId } });
    if (!office || office.paused) return;
    const platforms = channelSchedules(policy, office.channel).filter(({ times }) => times.length).map(({ platform }) => platform);
    if (!platforms.length) return;
    const day = localDay(now);
    const [draft] = await this.db.$queryRaw<Array<{ id: string; revision: number; topic: string; platform: string }>>`
      SELECT d.id, d.revision, d.topic, d.platform
      FROM "ContentDraft" d
      JOIN "AgentRun" r ON r.id = d."copyRunId"
      LEFT JOIN "ContentOpportunity" o ON o.id = d."opportunityId"
      LEFT JOIN "WorkflowTask" t ON t.id = d."productionTaskId"
      LEFT JOIN "WorkflowPlan" w ON w.id = t."workflowId"
      WHERE r."brandId" = ${brandId}
        AND (o.id IS NULL OR o."brandId" = ${brandId})
        AND (w.id IS NULL OR (w."brandId" = ${brandId} AND w."officeManaged"))
        AND d.platform = ANY(${platforms}::text[])
        AND (d."productionTaskId" IS NULL OR t.status = 'COMPLETED')
        AND COALESCE(d."recommendedMedia", lower(COALESCE(o.format, d.format))) NOT IN ('carousel', 'video', 'reels')
        AND d."activeImageId" IS NULL
        AND d.image IS NULL
        AND d."publishingTaskId" IS NULL
        AND d."publishingProjectId" IS NULL
        AND NOT d."publishingTextOnly"
        AND (NOT d."automaticHold" OR COALESCE(o.urgent, false))
        AND (NOT d."automaticHold" OR cardinality(d."sourceUrls") > 0)
        AND (o.id IS NULL OR (o."startDate" <= ${day} AND o."endDate" >= ${day}))
        AND d."createdAt" >= ${new Date(+now - office.freshnessDays * 86400000)}
        AND NOT EXISTS (SELECT 1 FROM "DraftImageAsset" a WHERE a."draftId" = d.id)
        AND NOT EXISTS (SELECT 1 FROM "Publication" p WHERE p."draftId" = d.id)
        AND NOT EXISTS (
          SELECT 1 FROM "OfficeInboxItem" i
          WHERE i."dedupeKey" = 'urgent-draft:' || d.id
            AND i.status IN ('archived', 'resolved')
        )
      ORDER BY COALESCE(o.urgent, false) DESC, (d."productionTaskId" IS NOT NULL) DESC, d."createdAt" ASC
      LIMIT 1
    `;
    if (!draft) return;
    let result: Awaited<ReturnType<DraftImageService['prepare']>>;
    try {
      result = await this.images.prepare(
        draft.id,
        { requestId: randomUUID(), kind: 'RENDERED', expectedRevision: draft.revision },
        undefined,
        { brandId, policyRevision: policy.revision },
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(`Automatic creative render failed for draft ${draft.id}: ${message}`);
      await this.db.officeInboxItem.upsert({
        where: { dedupeKey: `auto-creative:${draft.id}` },
        update: { message: `${draft.topic} — ${message}` },
        create: {
          dedupeKey: `auto-creative:${draft.id}`,
          kind: 'issue',
          priority: 'high',
          title: 'Post rasmi tayyorlanmadi',
          message: `${draft.topic} — ${message}`,
          origin: 'Creative Studio',
          reference: draft.id,
          nextAction: 'Content sahifasida rasmni qayta tayyorlang yoki o‘zingiz yuklang.',
        },
      });
      return;
    }
    if (result.status !== 'READY') {
      const detail = result.detail ? ` — ${result.detail}` : ` (${result.status})`;
      this.logger.warn(`Automatic creative render not READY for draft ${draft.id}: ${result.status}`);
      await this.db.officeInboxItem.upsert({
        where: { dedupeKey: `auto-creative:${draft.id}` },
        update: { message: `${draft.topic}${detail}` },
        create: {
          dedupeKey: `auto-creative:${draft.id}`,
          kind: 'issue',
          priority: 'high',
          title: 'Post rasmi tayyorlanmadi',
          message: `${draft.topic}${detail}`,
          origin: 'Creative Studio',
          reference: draft.id,
          nextAction: 'Content sahifasida rasmni qayta tayyorlang yoki o‘zingiz yuklang.',
        },
      });
    }
  }
}
