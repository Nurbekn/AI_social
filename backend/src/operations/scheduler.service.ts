import { setupSlotCount } from './channel-schedules';
import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { PublishingService } from '../publishing/publishing.service';
import { OfficeReportsService } from './office-reports.service';
import { nextReportTime, recoverableKinds, scheduledKinds, setupWorkflowBudget } from './office-schedule';
import { JobsService } from './jobs.service';

import { WorkflowService } from '../orchestration/workflow.service';
import { ResearchService } from '../research/research.service';
import { ScheduledPublicationService } from './scheduled-publication.service';
import { SmartNewsService } from './smart-news.service';
import { localDay, localTime, ownerTimezone } from '../atlas-command/owner-intent';
import { AutomaticCreativeService } from './automatic-creative.service';
import { FlowPromptsService } from '../video/flow-prompts';

@Injectable()
export class SchedulerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(SchedulerService.name);
  private timer?: NodeJS.Timeout;
  private busy = false;
  private nextAlertCheck = 0;
  constructor(
    private readonly db: DatabaseService,
    private readonly jobs: JobsService,
    private readonly publishing: PublishingService,
    private readonly workflows: WorkflowService,
    private readonly reports: OfficeReportsService,
    private readonly research: ResearchService,
    private readonly scheduledPublishing: ScheduledPublicationService,
    private readonly smartNews: SmartNewsService,
    private readonly automaticCreative: AutomaticCreativeService,
    private readonly flowPrompts: FlowPromptsService,
  ) {}
  async onModuleInit() {
    await this.recover();
    await this.workflows.tick(false);
    this.timer = setInterval(() => void this.tick(), 15000);
    this.timer.unref();
  }
  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }
  private async researchCycle() {
    const report = await this.research.collectScheduled();
    if (!report.some((item) => item.newItems > 0)) return;
    const policy = await this.db.automationPolicy.findUnique({ where: { id: 'owner' } });
    if (!policy?.setupCompleted || policy.officePaused || policy.emergencyStop || !policy.setupBrandId) return;
    const brandId = policy.setupBrandId;
    const office = await this.db.brandOffice.findUnique({ where: { brandId } });
    if (!office || office.paused) return;
    const now = new Date();
    const today = localTime(localDay(now), '00:00') ?? new Date(+now - 86400000);
    const used = await this.db.workflowPlan.count({ where: { brandId, officeManaged: true, createdAt: { gte: today } } });
    if (used >= setupWorkflowBudget(office.dailyWorkflowBudget, setupSlotCount(policy), policy.researchIntervalHours)) return;
    await this.workflows.createMarket(
      `research-cycle:${brandId}:${policy.nextResearchAt?.toISOString()}`,
      'Evaluate newly collected editorial evidence', brandId, { limit: 3 }, true,
    );
  }
  private async ensureReports(now: Date) {
    await this.db.$transaction(async tx => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(723012659)`;
      const policy = await tx.automationPolicy.findUnique({ where: { id: 'owner' } });
      if (!policy?.setupCompleted || policy.officePaused || policy.emergencyStop || !policy.setupBrandId) return;
      const brandId = policy.setupBrandId;
      const office = await tx.brandOffice.findUnique({ where: { brandId } });
      if (!office || office.paused) return;
      const timezone = ownerTimezone();
      for (const kind of ['briefing', 'meeting'] as const) {
        const key = `setup-report-${brandId}-${kind}:`;
        const existing = await tx.scheduledJob.findFirst({
          where: {
            brandId,
            kind,
            OR: [
              { officeKey: { startsWith: key } },
              { autoRun: true, officeRepeatDays: kind === 'meeting' ? 7 : 1,
                status: { in: ['WAITING', 'READY', 'RUNNING'] } },
            ],
          },
          select: { id: true },
        });
        if (existing) continue;
        const schedule = nextReportTime(now, kind === 'meeting', timezone);
        if (!schedule) continue;
        await tx.scheduledJob.create({
          data: {
            brandId, kind, runAt: schedule.runAt, autoRun: true,
            officeKey: key + schedule.runAt.toISOString(),
            officeClock: schedule.clock,
            officeLanguage: office.language,
            officeRepeatDays: kind === 'meeting' ? 7 : 1,
            repeatDailyTimezone: timezone,
          },
        });
      }
    });
  }

  private async recover() {
    const now = new Date();
    await this.db.scheduledJob.updateMany({
      where: {
        status: 'RUNNING',
        kind: { in: recoverableKinds },
        collectionAttempts: { lt: 2 },
        OR: [{ leaseExpiresAt: null }, { leaseExpiresAt: { lte: now } }],
      },
      data: {
        status: 'READY',
        leaseToken: null,
        leaseExpiresAt: null,
        summary: 'Resuming interrupted idempotent responsibility',
      },
    });
    await this.db.scheduledJob.updateMany({
      where: {
        status: 'RUNNING',
        OR: [{ leaseExpiresAt: null }, { leaseExpiresAt: { lte: new Date() } }],
      },
      data: {
        status: 'UNKNOWN',
        summary: 'Execution lease expired; review the outcome before retrying',
        completedAt: new Date(),
        leaseToken: null,
        leaseExpiresAt: null,
      },
    });
    await this.publishing.recover();
  }

  private async tick() {
    if (this.busy) return;
    this.busy = true;
    try {
      await this.recover();
      await this.db.scheduledJob.updateMany({
        where: { status: 'WAITING', runAt: { lte: new Date() } },
        data: { status: 'READY' },
      });
      const enabled = process.env.ENABLE_LOCAL_SCHEDULER === 'true';
      void this.workflows
        .tick(enabled)
        .catch(() => this.logger.warn('Workflow scheduler cycle failed'));
      if (!enabled) return;
      await this.researchCycle().catch(() => this.logger.warn('Research cycle failed'));
      await this.automaticCreative.tick().catch((error: unknown) =>
        this.logger.error(`Automatic creative cycle failed: ${error instanceof Error ? error.message : String(error)}`),
      );
      await this.scheduledPublishing.tick().catch((error: unknown) =>
        this.logger.error(`Scheduled publication failed: ${error instanceof Error ? error.message : String(error)}`),
      );
      await this.smartNews.tick().catch(() => this.logger.warn('Smart news cycle failed'));
      if (this.nextAlertCheck <= Date.now()) {
        this.nextAlertCheck = Date.now() + 60_000;
        await this.ensureReports(new Date()).catch(() => this.logger.warn('Office report scheduling failed'));
        await this.reports
          .alerts()
          .catch(() => this.logger.warn('Office alert check failed'));
        await this.flowPrompts
          .ensureMorningDailyIdea(new Date())
          .catch((error: unknown) =>
            this.logger.warn(
              `Daily reel idea morning check failed: ${error instanceof Error ? error.message : String(error)}`,
            ),
          );
      }
      const [job] = await this.db.$queryRaw<Array<{ id: string }>>`
        SELECT j.id FROM "ScheduledJob" j
        LEFT JOIN "BrandOffice" b ON b."brandId" = j."brandId"
        WHERE j.status = 'READY' AND j.kind = ANY(${scheduledKinds}::text[])
          AND j."autoRun" AND j."runAt" <= NOW()
          AND COALESCE(b.paused, false) = false
          AND NOT EXISTS (SELECT 1 FROM "AutomationPolicy" WHERE id = 'owner' AND ("emergencyStop" OR "officePaused"))
        ORDER BY j."runAt", j.id LIMIT 1
      `;
      if (job) await this.jobs.run(job.id, true);
    } catch {
      this.logger.warn('Scheduler cycle failed');
    } finally {
      this.busy = false;
    }
  }
}
