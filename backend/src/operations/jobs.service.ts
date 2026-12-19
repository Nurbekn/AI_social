import { channelSchedules, parseSetupReserveTask, preparationClock } from './channel-schedules';
import { GrowthPlanningService } from '../intelligence/growth-planning.service';
import {
  nextOccurrence,
  recoverableKinds,
  scheduledKinds,
} from './office-schedule';
import { OfficeDirectorService } from './office-director.service';
import { OfficeReportsService } from './office-reports.service';
import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { AgentRuntimeService } from '../agent-runtime/agent-runtime.service';
import { getConfiguredTarget } from '../publishing/integration-targets';
import { AutonomyService } from '../publishing/autonomy.service';
import { PublishingService } from '../publishing/publishing.service';
import { ResearchService } from '../research/research.service';
import type {
  CreateAgentJobDto,
  CreateResearchJobDto,
  CreatePublishJobDto,
} from './operations.dto';
type FinalStatus = 'COMPLETED' | 'PARTIAL' | 'DEFERRED' | 'FAILED' | 'UNKNOWN';

@Injectable()
export class JobsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly runtime: AgentRuntimeService,
    private readonly research: ResearchService,
    private readonly publishing: PublishingService,
    private readonly autonomy: AutonomyService,
    private readonly director: OfficeDirectorService,
    private readonly reports: OfficeReportsService,
    private readonly growth: GrowthPlanningService,
  ) {}
  async createAgentJob(dto: CreateAgentJobDto) {
    const [agent, brand] = await Promise.all([
      this.db.agent.findUnique({ where: { id: dto.agentId } }),
      this.db.brandProfile.findUnique({ where: { id: dto.brandId } }),
    ]);
    if (!agent || !brand)
      throw new NotFoundException('Agent or brand not found');
    if (agent.status !== 'ACTIVE' || agent.catalogKey === 'atlas')
      throw new ForbiddenException('Agent unavailable');
    return this.db.scheduledJob.create({
      data: {
        kind: 'agent',
        agentId: dto.agentId,
        brandId: dto.brandId,
        task: dto.task.trim(),
        noteIds: dto.noteIds ?? [],
        runAt: new Date(dto.runAt),
      },
    });
  }
  createResearchJob(dto: CreateResearchJobDto) {
    return this.db.scheduledJob.create({
      data: {
        kind: 'research',
        runAt: new Date(dto.runAt),
        autoRun: dto.autoRun,
      },
    });
  }
  async createPublishJob(dto: CreatePublishJobDto) {
    await this.autonomy.getPolicy();
    return this.db.$transaction(async (tx) => {
      const policy = await this.autonomy.lock(tx);
      if (
        process.env.ENABLE_AUTONOMOUS_PUBLISHING !== 'true' ||
        policy.mode !== 'AUTONOMOUS' ||
        policy.emergencyStop ||
        policy.officePaused ||
        !policy.autoPublish ||
        policy.revision !== dto.policyRevision
      )
        throw new ForbiddenException('Automatic publishing disabled');
      const draft = await tx.contentDraft.findUnique({
        where: { id: dto.draftId },
      });
      if (
        !draft ||
        draft.revision !== dto.draftRevision ||
        (draft.platform && draft.platform !== 'telegram')
      )
        throw new ConflictException('Draft unavailable');
      if (await getConfiguredTarget(tx, 'telegram') !== dto.targetId)
        throw new ConflictException('Target changed');
      const time = Date.parse(dto.runAt);
      if (
        !Number.isFinite(time) ||
        time <= Date.now() ||
        time > Date.now() + 30 * 86400000
      )
        throw new BadRequestException('Invalid schedule');
      await this.autonomy.assertAutomaticWindow(tx, new Date(time));
      await this.publishing.authorizeAutomaticDraft(tx, draft, new Date(time));
      const duplicate = await tx.scheduledJob.findFirst({
        where: {
          kind: 'publish-telegram',
          draftId: dto.draftId,
          targetId: dto.targetId,
          status: { in: ['WAITING', 'READY', 'RUNNING'] },
        },
      });
      if (duplicate) {
        if (
          +duplicate.runAt === time &&
          duplicate.draftRevision === dto.draftRevision &&
          duplicate.policyRevision === dto.policyRevision
        )
          return duplicate;
        throw new ConflictException(
          'Draft already scheduled for this destination',
        );
      }
      return tx.scheduledJob.create({
        data: {
          kind: 'publish-telegram',
          draftId: dto.draftId,
          draftRevision: dto.draftRevision,
          targetId: dto.targetId,
          policyRevision: dto.policyRevision,
          runAt: new Date(time),
          autoRun: true,
        },
      });
    });
  }
  list() {
    return this.db.scheduledJob.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
  async cancel(id: string) {
    const r = await this.db.scheduledJob.updateMany({
      where: { id, status: { in: ['WAITING', 'READY'] } },
      data: { status: 'CANCELLED', completedAt: new Date() },
    });
    if (r.count !== 1) throw new ConflictException('Job cannot be cancelled');
    return { status: 'CANCELLED' };
  }
  async run(id: string, automatic = false) {
    if (automatic && process.env.ENABLE_LOCAL_SCHEDULER !== 'true')
      throw new ForbiddenException('Automatic execution disabled');
    const leaseToken = randomUUID();
    const claimed = await this.db.$transaction(async (tx) => {
      const now = new Date();
      if (automatic) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(723012650)`;
        if (
          await tx.scheduledJob.findFirst({
            where: {
              status: 'RUNNING',
              autoRun: true,
              leaseExpiresAt: { gt: now },
            },
            select: { id: true },
          })
        )
          throw new ConflictException('Scheduler worker is already active');
      }
      const research = await tx.scheduledJob.findUnique({
        where: { id },
        select: { kind: true, brandId: true, autoRun: true },
      });
      if (research?.autoRun) {
        const policy = await tx.automationPolicy.findUnique({
          where: { id: 'owner' },
        });
        if (!policy?.setupCompleted || policy.emergencyStop || policy.officePaused)
          throw new ForbiddenException('AI team is not started or is paused');
      }
      if (
        research?.brandId &&
        !['agent', 'publish-telegram'].includes(research.kind)
      ) {
        const office = await tx.brandOffice.findUnique({
          where: { brandId: research.brandId },
        });
        if (office?.paused)
          throw new ForbiddenException('Brand office is paused');
      }
      return tx.scheduledJob.updateMany({
        where: {
          id,
          status: { in: ['WAITING', 'READY'] },
          runAt: { lte: now },
          ...(automatic ? { kind: { in: scheduledKinds }, autoRun: true } : {}),
        },
        data: {
          status: 'RUNNING',
          startedAt: now,
          leaseToken,
          ...(research && recoverableKinds.includes(research.kind)
            ? { collectionAttempts: { increment: 1 } }
            : {}),
          leaseExpiresAt: new Date(now.getTime() + 10 * 60_000),
        },
      });
    });
    if (claimed.count !== 1)
      throw new ConflictException('Job unavailable or already claimed');
    try {
      const job = await this.db.scheduledJob.findUniqueOrThrow({
        where: { id },
      });
      if (job.kind.startsWith('growth-')) {
        if (!job.brandId)
          throw new BadRequestException(
            'Growth responsibility requires a brand',
          );
        if (job.kind === 'growth-review')
          await this.growth.officeReview(
            job.brandId,
            job.id,
            job.officeLanguage,
          );
        if (job.kind === 'growth-analytics') {
          try {
            await this.growth.collectTelegram(job.brandId);
          } catch (error) {
            if (!(error instanceof ServiceUnavailableException)) throw error;
            return await this.finish(
              id,
              leaseToken,
              'DEFERRED',
              'Telegram analytics unavailable. The next scheduled occurrence will try again.',
            );
          }
        }
        if (job.kind === 'growth-experiments') {
          const experiments = await this.db.growthExperiment.findMany({
            where: { brandId: job.brandId, status: 'collecting' },
            select: { id: true },
            take: 20,
          });
          for (const experiment of experiments)
            await this.growth.experimentAction(experiment.id, 'evaluate');
        }
        return await this.finish(
          id,
          leaseToken,
          'COMPLETED',
          'Growth responsibility completed',
        );
      }
      if (job.kind === 'briefing' || job.kind === 'meeting')
        return await this.finish(
          id,
          leaseToken,
          'COMPLETED',
          'Report delivered to Atlas Inbox',
        );
      if (job.kind === 'event')
        return await this.finish(
          id,
          leaseToken,
          'COMPLETED',
          'Calendar reminder delivered to Atlas Inbox',
        );
      if (['reserve', 'opportunities', 'creative'].includes(job.kind)) {
        const summary = await this.director.dispatch(job);
        return await this.finish(id, leaseToken, 'COMPLETED', summary);
      }
      if (job.kind === 'publish-telegram') {
        if (Date.now() - +job.runAt > 15 * 60_000)
          return await this.finish(
            id,
            leaseToken,
            'FAILED',
            'Publication window missed; owner must review and reschedule',
          );
        await this.db.$transaction((tx) =>
          this.autonomy.assertAutomaticWindow(tx, job.runAt),
        );
        if (
          !job.draftId ||
          !job.targetId ||
          !job.draftRevision ||
          !job.policyRevision
        )
          return await this.finish(
            id,
            leaseToken,
            'FAILED',
            'Incomplete publication job',
          );
        const publication = await this.publishing.publishTelegram(
          job.draftId,
          job.draftRevision,
          job.targetId,
          job.policyRevision,
        );
        return await this.finish(
          id,
          leaseToken,
          publication.status === 'PUBLISHED'
            ? 'COMPLETED'
            : publication.status === 'FAILED'
              ? 'FAILED'
              : 'UNKNOWN',
          `Publication: ${publication.id} (${publication.status})`,
        );
      }
      if (job.kind === 'research') {
        const region = job.task?.startsWith('region:')
          ? job.task.slice(7)
          : undefined;
        const report = automatic || job.autoRun
          ? await this.research.collectScheduled()
          : await this.research.collect(
              region ? undefined : (job.task ?? undefined),
              region,
            );
        const ok = report.filter(
          (x) => x.status === 'COMPLETED' || x.status === 'CACHED',
        ).length;
        return await this.finish(
          id,
          leaseToken,
          report.length === 0
            ? 'FAILED'
            : ok === 0
              ? report.every((item) => item.status === 'DEFERRED')
                ? 'DEFERRED'
                : 'FAILED'
              : ok === report.length
                ? 'COMPLETED'
                : 'PARTIAL',
          report.length
            ? JSON.stringify(report)
            : 'No enabled research sources matched the schedule.',
        );
      }
      if (
        job.kind !== 'agent' ||
        !job.agentId ||
        !job.task ||
        !job.brandId ||
        automatic
      )
        throw new BadRequestException('Invalid agent job');
      const notes = await this.db.memoryNote.findMany({
        where: {
          id: { in: job.noteIds },
          brandId: job.brandId,
          archivedAt: null,
        },
      });
      if (notes.length !== job.noteIds.length)
        return await this.finish(
          id,
          leaseToken,
          'FAILED',
          'Selected memory unavailable',
        );
      const result = await this.runtime.run(
        {
          requestId: job.id,
          agentId: job.agentId,
          brandId: job.brandId,
          task: job.task,
        },
        {
          evidence: notes
            .sort((a, b) => a.id.localeCompare(b.id))
            .map((note) => ({
              id: `brand-note:${note.id}`,
              content: JSON.stringify({
                category: note.category,
                content: note.content.slice(0, 600),
              }),
            })),
        },
      );
      return await this.finish(
        id,
        leaseToken,
        result.status === 'RUNNING'
          ? 'UNKNOWN'
          : result.status === 'BLOCKED'
            ? 'FAILED'
            : result.status,
        `Agent execution: ${result.status}`,
        result.id,
      );
    } catch (error) {
      if (
        error instanceof ForbiddenException ||
        error instanceof ConflictException ||
        error instanceof BadRequestException
      )
        return await this.finish(
          id,
          leaseToken,
          'FAILED',
          typeof error.message === 'string'
            ? error.message.slice(0, 300)
            : 'Execution blocked by policy or job state.',
        );
      return await this.finish(
        id,
        leaseToken,
        'UNKNOWN',
        'Execution interrupted. Review before retrying.',
      );
    }
  }
  private async finish(
    id: string,
    leaseToken: string,
    status: FinalStatus,
    summary: string,
    agentRunId?: string,
  ) {
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(723012659)`;
      const updated = await tx.scheduledJob.updateMany({
        where: { id, status: 'RUNNING', leaseToken },
        data: {
          status,
          summary,
          agentRunId,
          completedAt: new Date(),
          leaseToken: null,
          leaseExpiresAt: null,
        },
      });
      const job = await tx.scheduledJob.findUniqueOrThrow({ where: { id } });
      if (!updated.count) return job;
      if (
        status === 'COMPLETED' &&
        (job.kind === 'briefing' || job.kind === 'meeting')
      )
        await this.reports.saveReport(job, tx);
      if (status === 'COMPLETED' && job.kind === 'event')
        await tx.officeInboxItem.upsert({
          where: { dedupeKey: 'event:' + job.id },
          update: {},
          create: {
            dedupeKey: 'event:' + job.id,
            kind: 'result',
            priority: 'normal',
            title: job.task ?? 'Calendar reminder',
            message: 'Scheduled calendar reminder',
            origin: 'Calendar',
            reference: job.id,
            nextAction: 'Review the planned preparation or event.',
          },
        });
      const timezone = job.repeatDailyTimezone;
      const repeat = job.officeRepeatDays ?? (job.kind === 'research' ? 1 : 0);
      const setupReserve = parseSetupReserveTask(job.task);
      const setupJob = setupReserve || job.task === 'setup-discovery';
      const policy = setupJob ? await tx.automationPolicy.findUnique({ where: { id: 'owner' } }) : null;
      const schedules = policy && policy.setupBrandId === job.brandId ? channelSchedules(policy) : [];
      const earliest = schedules.flatMap(({ times }) => times).sort()[0];
      const stillScheduled = !setupJob || (setupReserve
        ? schedules.some(({ platform, times }) => platform === setupReserve.platform && times.includes(setupReserve.time))
        : !!earliest && job.officeClock === preparationClock(earliest, 120));
      if (stillScheduled && timezone && repeat && status !== 'UNKNOWN') {
        const clock =
          job.officeClock ??
          new Intl.DateTimeFormat('sv-SE', {
            timeZone: timezone,
            hour: '2-digit',
            minute: '2-digit',
            hourCycle: 'h23',
          }).format(job.runAt);
        const now = new Date();
        const runAt = nextOccurrence(
          now > job.runAt ? now : job.runAt,
          job.runAt,
          clock,
          timezone,
          repeat,
        );
        if (runAt)
          await tx.scheduledJob.create({
            data: {
              kind: job.kind,
              task: job.task,
              autoRun: job.autoRun,
              runAt,
              brandId: job.brandId,
              agentId: job.agentId,
              repeatDailyTimezone: timezone,
              officeRepeatDays: job.officeRepeatDays,
              officeClock: job.officeClock,
              officeLanguage: job.officeLanguage,
              officeKey: job.officeKey
                ? job.officeKey.split(':')[0] + ':' + runAt.toISOString()
                : undefined,
            },
          });
      }
      return job;
    });
  }
}
