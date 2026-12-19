import { setupSlotCount } from './channel-schedules';
import { setupWorkflowBudget } from './office-schedule';
import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { WorkflowService } from '../orchestration/workflow.service';
import { TelegramService } from '../publishing/telegram.service';
import { localDay, localTime } from '../atlas-command/owner-intent';

@Injectable()
export class SmartNewsService {
  constructor(private readonly db: DatabaseService, private readonly workflows: WorkflowService, private readonly telegram: TelegramService) {}

  async tick() {
    const policy = await this.db.automationPolicy.findUnique({ where: { id: 'owner' } });
    if (!policy?.setupCompleted || policy.officePaused || policy.emergencyStop || !policy.setupBrandId || process.env.ENABLE_LOCAL_SCHEDULER !== 'true') return;
    const brandId = policy.setupBrandId;
    const office = await this.db.brandOffice.findUnique({ where: { brandId } });
    if (!office || office.paused) return;
    await this.prepareUrgent(brandId, office.channel === 'instagram' ? 'instagram' : 'telegram', office.language === 'uz' ? 'uz' : 'en', setupWorkflowBudget(office.dailyWorkflowBudget, setupSlotCount(policy), policy.researchIntervalHours));
    await this.notifyReady(brandId, policy.setupOwnerAlerts);
  }

  private async prepareUrgent(brandId: string, channel: 'telegram' | 'instagram', language: 'uz' | 'en', budget: number) {
    const now = new Date();
    const day = localDay(now);
    const today = localTime(day, '00:00') ?? new Date(+now - 86400000);
    const used = await this.db.workflowPlan.count({ where: { brandId, officeManaged: true, createdAt: { gte: today } } });
    if (used >= budget) return;
    const candidates = await this.db.contentOpportunity.findMany({
      where: { brandId, urgent: true, startDate: { lte: day }, endDate: { gte: day }, createdAt: { gte: new Date(+now - 24 * 3600000) }, platform: { in: [channel, 'general'] } },
      orderBy: { createdAt: 'desc' }, take: 5,
    });
    for (const opportunity of candidates) {
      const [draft, workflow] = await Promise.all([
        this.db.contentDraft.findFirst({ where: { opportunityId: opportunity.id, platform: channel }, select: { id: true } }),
        this.db.workflowPlan.findFirst({ where: { brandId, intelligence: { path: ['opportunityId'], equals: opportunity.id } }, select: { id: true } }),
      ]);
      if (draft || workflow) continue;
      await this.workflows.createProduction(`urgent:${opportunity.id}:${channel}`, 'Prepare time-sensitive editorial draft', opportunity.id, channel, language, true);
      break;
    }
  }

  private async notifyReady(brandId: string, telegramEnabled: boolean) {
    const drafts = await this.db.$queryRaw<Array<{ id: string; topic: string }>>`
      SELECT d.id, d.topic FROM "ContentDraft" d
      JOIN "ContentOpportunity" o ON o.id = d."opportunityId"
      JOIN "WorkflowTask" t ON t.id = d."productionTaskId"
      WHERE o."brandId" = ${brandId} AND o.urgent
        AND t.status = 'COMPLETED' AND d."automaticHold"
        AND d."createdAt" >= ${new Date(Date.now() - 24 * 3600000)}
        AND (
          EXISTS (
            SELECT 1 FROM "DraftImageAsset" a
            WHERE a.id = d."activeImageId"
              AND a.status = 'READY'
              AND a.bytes IS NOT NULL
          )
          OR octet_length(d.image) > 0
          OR (d."publishingTextOnly" AND d.platform = 'telegram')
        )
        AND NOT EXISTS (SELECT 1 FROM "Publication" p WHERE p."draftId" = d.id)
      ORDER BY d."createdAt" DESC LIMIT 5
    `;
    for (const draft of drafts) {
      const key = `urgent-draft:${draft.id}`;
      const notice = await this.db.officeInboxItem.upsert({
        where: { dedupeKey: key }, update: {},
        create: {
          dedupeKey: key, kind: 'opportunity', priority: 'high',
          title: 'Muhim post qoralamasi tayyorlandi', message: draft.topic,
          origin: 'Smart News', reference: draft.id,
          nextAction: 'Postni, manbalarni va mediani tekshirib, nashr qilish yoki rad etishni tanlang.',
        },
      });
      if (!telegramEnabled || notice.status === 'archived' || notice.status === 'resolved') continue;
      const claimed = await this.db.ownerAlertDelivery.createMany({ data: [{ id: key }], skipDuplicates: true });
      if (!claimed.count) continue;
      let status = 'UNKNOWN';
      try {
        await this.telegram.sendOwnerAlert([
          '⚡ Muhim post qoralamasi tayyorlandi!', '', draft.topic.slice(0, 200), '',
          'Atlas ushbu mavzuni dolzarb deb baholadi.', 'Post hali nashr qilinmagan.', '',
          'AI OS → Inbox sahifasini ochib,', 'postni ko‘ring va qaror qabul qiling.',
        ].join('\n'));
        status = 'SENT';
      } catch {
        status = 'REVIEW_REQUIRED';
      }
      await this.db.ownerAlertDelivery.update({ where: { id: key }, data: { status } });
    }
  }
}
