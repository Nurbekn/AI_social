import { channelSchedules } from '../operations/channel-schedules';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';

import { OfficeReportsService } from '../operations/office-reports.service';
import type { OfficeInboxDto } from '../operations/office.dto';
import { localTime, ownerTimezone } from './owner-intent';
import { ModelRouterService } from '../model-router/model-router.service';

const scheduleStatus = {
  WAITING: 'scheduled',
  READY: 'scheduled',
  QUEUED: 'scheduled',
  WAITING_DEPENDENCY: 'scheduled',
  DEFERRED: 'deferred',
  PAUSED: 'paused',
  WAITING_APPROVAL: 'awaiting_approval',
  RUNNING: 'running',
  COMPLETED: 'completed',
  FAILED: 'failed',
  CANCELLED: 'cancelled',
  INTERRUPTED: 'failed',
  UNKNOWN: 'failed',
  PARTIAL: 'failed',
} as const;

@Injectable()
export class OfficeService {
  constructor(
    private readonly db: DatabaseService,
    private readonly reports: OfficeReportsService,
    private readonly router: ModelRouterService,
  ) {}

  async planner(date: string) {
    const timezone = ownerTimezone();
    const start =
      typeof date === 'string' ? localTime(date, '00:00', timezone) : undefined;
    if (!start) throw new BadRequestException('A valid local day is required');
    const nextDay = new Date(Date.parse(date + 'T00:00:00Z') + 86400000)
      .toISOString()
      .slice(0, 10);
    const end = localTime(nextDay, '00:00', timezone);
    if (!end)
      throw new BadRequestException('Local day boundary is unavailable');
    const range = { gte: start, lt: end };
    const [jobs, tasks, slots, policy] = await Promise.all([
      this.db.scheduledJob.findMany({
        where: { runAt: range },
        orderBy: { runAt: 'asc' },
        take: 100,
      }),
      this.db.workflowTask.findMany({
        where: { runAt: range },
        orderBy: { runAt: 'asc' },
        include: {
          workflow: {
            select: { objective: true, brandId: true, officeManaged: true, intelligence: true },
          },
        },
        take: 100,
      }),
      this.db.scheduledPublicationSlot.findMany({
        where: { scheduledAt: range },
        orderBy: { scheduledAt: 'asc' },
        take: 100,
      }),
      this.db.automationPolicy.findUnique({ where: { id: 'owner' } }),
    ]);
    const office = policy?.setupBrandId
      ? await this.db.brandOffice.findUnique({ where: { brandId: policy.setupBrandId } })
      : null;
    const plannedSlots = policy?.setupCompleted && policy.autoPublish &&
      policy.mode === 'AUTONOMOUS' && office?.mode === 'AUTONOMOUS'
      ? channelSchedules(policy, office.channel).flatMap(({ platform: channel, times }) => times.flatMap(clock => {
          const at = localTime(date, clock, timezone);
          const id = `${office.brandId}:${channel}:${date}:${clock}`;
          if (!at || at <= new Date() || slots.some(slot => slot.id === id)) return [];
          const paused = process.env.ENABLE_LOCAL_SCHEDULER !== 'true' ||
            process.env.ENABLE_AUTONOMOUS_PUBLISHING !== 'true' ||
            (channel === 'telegram' ? process.env.ENABLE_TELEGRAM_PUBLISHING : process.env.ENABLE_ZERNIO_PUBLISHING) !== 'true' ||
            office.paused || policy.officePaused || policy.emergencyStop;
          return [{ id, brandId: office.brandId, platform: channel, scheduledAt: at, draftId: null, status: paused ? 'PAUSED' : 'PLANNED' }];
        }))
      : [];
    const ids = [
      ...new Set(
        [...jobs, ...tasks].flatMap((item) =>
          item.agentId ? [item.agentId] : [],
        ),
      ),
    ];
    const agents = await this.db.agent.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true },
    });
    const assigned = new Map(agents.map((agent) => [agent.id, agent.name]));
    const draftIds = [...new Set(slots.flatMap(slot => slot.draftId ? [slot.draftId] : []))];
    const issueKeys = slots
      .filter(slot => ['FAILED', 'REVIEW_REQUIRED', 'UNCERTAIN', 'BLOCKED'].includes(slot.status))
      .map(slot => `scheduled-post:${slot.id}`);
    const [drafts, issues, publishedDraftRows, candidateDrafts] = await Promise.all([
      draftIds.length ? this.db.contentDraft.findMany({
        where: { id: { in: draftIds } },
        select: {
          id: true,
          topic: true,
          text: true,
          activeImageId: true,
          publishingTextOnly: true,
          publishingTaskId: true,
        },
      }) : [],
      issueKeys.length ? this.db.officeInboxItem.findMany({
        where: { dedupeKey: { in: issueKeys } },
        select: { dedupeKey: true, message: true },
      }) : [],
      this.db.publication?.findMany
        ? this.db.publication.findMany({
            where: { status: 'PUBLISHED' },
            select: { draftId: true, platform: true, publishedAt: true },
            orderBy: { publishedAt: 'asc' },
            take: 500,
          })
        : Promise.resolve([] as Array<{ draftId: string; platform: string; publishedAt: Date | null }>),
      this.db.contentDraft?.findMany
        ? this.db.contentDraft.findMany({
            where: {
              platform: { in: ['telegram', 'instagram'] },
              automaticHold: false,
            },
            orderBy: { createdAt: 'asc' },
            select: {
              id: true,
              topic: true,
              text: true,
              platform: true,
              activeImageId: true,
              publishingTextOnly: true,
              publishingTaskId: true,
            },
            take: 60,
          })
        : [],
    ]);
    const publishedSet = new Set(publishedDraftRows.map((p) => p.draftId));
    const draftMeta = new Map(
      [...drafts, ...candidateDrafts].map((draft) => {
        const title = (
          draft.topic.trim() ||
          draft.text.split(/\r?\n/).find((line) => line.trim())?.trim() ||
          ''
        ).slice(0, 140);
        const mediaStatus: 'ready' | 'auto' | 'text-only' = draft.publishingTextOnly
          ? 'text-only'
          : draft.activeImageId || draft.publishingTaskId
            ? 'ready'
            : 'auto';
        return [draft.id, { title, mediaStatus }];
      }),
    );
    const issuesBySlot = new Map(issues.map(issue => [
      issue.dedupeKey,
      issue.message.replace(/^Nashr amalga oshmadi:\s*/, ''),
    ]));

    const combinedSlots = [...slots, ...plannedSlots]
      .filter(slot => ['telegram', 'instagram'].includes(slot.platform))
      .map(slot => ({ ...slot }));

    // Reconcile slots against real PUBLISHED Publication records for this local day:
    // (A) Any slot whose linked draftId is already PUBLISHED -> mark PUBLISHED in DB & memory.
    const existingSlotIds = new Set(slots.map((s) => s.id));
    for (const slot of combinedSlots) {
      if (slot.status !== 'PUBLISHED' && slot.draftId && publishedSet.has(slot.draftId)) {
        slot.status = 'PUBLISHED';
        if (existingSlotIds.has(slot.id) && this.db.scheduledPublicationSlot?.update) {
          await this.db.scheduledPublicationSlot
            .update({ where: { id: slot.id }, data: { status: 'PUBLISHED' } })
            .catch(() => undefined);
        }
      }
    }

    // (B) Any same-day PUBLISHED Publication not yet linked to a PUBLISHED slot -> link & mark earliest open slot PUBLISHED.
    const alreadyLinkedDraftIds = new Set(
      combinedSlots.filter((s) => s.status === 'PUBLISHED' && s.draftId).map((s) => s.draftId!),
    );
    const sameDayUnlinkedPubs = publishedDraftRows.filter(
      (p) =>
        p.publishedAt &&
        p.publishedAt >= start &&
        p.publishedAt < end &&
        !alreadyLinkedDraftIds.has(p.draftId),
    );
    for (const pub of sameDayUnlinkedPubs) {
      const candidateSlots = combinedSlots
        .filter((s) => s.platform === pub.platform && s.status !== 'PUBLISHED')
        .sort(
          (a, b) =>
            Math.abs(+a.scheduledAt - +pub.publishedAt!) -
            Math.abs(+b.scheduledAt - +pub.publishedAt!),
        );
      const targetSlot = candidateSlots[0];
      if (!targetSlot) continue;
      targetSlot.status = 'PUBLISHED';
      targetSlot.draftId = pub.draftId;
      alreadyLinkedDraftIds.add(pub.draftId);
      if (existingSlotIds.has(targetSlot.id) && this.db.scheduledPublicationSlot?.update) {
        await this.db.scheduledPublicationSlot
          .update({
            where: { id: targetSlot.id },
            data: { status: 'PUBLISHED', draftId: pub.draftId },
          })
          .catch(() => undefined);
      } else if (this.db.scheduledPublicationSlot?.upsert) {
        await this.db.scheduledPublicationSlot
          .upsert({
            where: { id: targetSlot.id },
            update: { status: 'PUBLISHED', draftId: pub.draftId },
            create: {
              id: targetSlot.id,
              brandId: targetSlot.brandId,
              platform: targetSlot.platform,
              scheduledAt: targetSlot.scheduledAt,
              draftId: pub.draftId,
              status: 'PUBLISHED',
            },
          })
          .catch(() => undefined);
      }
    }

    // Ensure draftMeta has titles for any newly reconciled published draftIds
    const missingMetaIds = combinedSlots
      .map((s) => s.draftId)
      .filter((id): id is string => Boolean(id && !draftMeta.has(id)));
    if (missingMetaIds.length && this.db.contentDraft?.findMany) {
      const extraDrafts = await this.db.contentDraft
        .findMany({
          where: { id: { in: [...new Set(missingMetaIds)] } },
          select: {
            id: true,
            topic: true,
            text: true,
            activeImageId: true,
            publishingTextOnly: true,
            publishingTaskId: true,
          },
        })
        .catch(() => []);
      for (const draft of extraDrafts) {
        const title = (
          draft.topic.trim() ||
          draft.text.split(/\r?\n/).find((line) => line.trim())?.trim() ||
          ''
        ).slice(0, 140);
        const mediaStatus: 'ready' | 'auto' | 'text-only' = draft.publishingTextOnly
          ? 'text-only'
          : draft.activeImageId || draft.publishingTaskId
            ? 'ready'
            : 'auto';
        draftMeta.set(draft.id, { title, mediaStatus });
      }
    }
    const pinnedIds = new Set(combinedSlots.flatMap((s) => (s.draftId ? [s.draftId] : [])));
    const upcomingQueueByPlatform = new Map<string, string[]>();
    for (const d of candidateDrafts) {
      if (!d.platform || publishedSet.has(d.id) || pinnedIds.has(d.id)) continue;
      const list = upcomingQueueByPlatform.get(d.platform) ?? [];
      list.push(d.id);
      upcomingQueueByPlatform.set(d.platform, list);
    }
    const queueCursor = new Map<string, number>();
    const hasInstagramSlots = combinedSlots.some(slot => slot.platform === 'instagram');
    const instagramDailyTasks: Array<{
      id: string;
      kind: string;
      brandId: string | null;
      canCancel: boolean;
      title: string;
      failureReason?: string;
      scheduledAt: Date;
      status: 'completed' | 'scheduled' | 'failed' | 'paused';
      assignedAgent: string;
      platform: 'instagram';
    }> = [];
    if (!hasInstagramSlots) {
      const igPlanRow = this.db.officeInboxItem?.findUnique
        ? await this.db.officeInboxItem.findUnique({
            where: { dedupeKey: `instagram-daily-plan:${date}` },
            select: { evidence: true },
          })
        : null;
      const ev = (igPlanRow?.evidence && typeof igPlanRow.evidence === 'object'
        ? igPlanRow.evidence
        : null) as Record<string, unknown> | null;
      const idea = ev?.idea as Record<string, unknown> | undefined;
      const ideaTitle = typeof idea?.title === 'string' && idea.title.trim() ? idea.title.trim() : null;
      const prepStatus = ev?.prepStatus;
      const outcome = ev?.outcome;
      const outcomeDetail = typeof ev?.outcomeDetail === 'string' ? ev.outcomeDetail : undefined;
      const igPaused = Boolean(policy?.officePaused || policy?.emergencyStop || office?.paused);
      const prepAt = localTime(date, '10:00', timezone);
      const fallbackAt = localTime(date, '20:00', timezone);
      if (prepAt) {
        instagramDailyTasks.push({
          id: `instagram-daily-prep:${date}`,
          kind: 'instagram-daily-prep',
          brandId: policy?.setupBrandId ?? null,
          canCancel: false,
          title: ideaTitle ? `Reel tayyorlash: ${ideaTitle}` : 'Reels g‘oyasi va Flow promptlar tayyorlash',
          scheduledAt: prepAt,
          status:
            prepStatus === 'READY'
              ? 'completed'
              : prepStatus === 'FAILED'
                ? 'failed'
                : igPaused
                  ? 'paused'
                  : 'scheduled',
          assignedAgent: 'Reels Studio',
          platform: 'instagram',
        });
      }
      if (fallbackAt) {
        instagramDailyTasks.push({
          id: `instagram-daily-fallback:${date}`,
          kind: 'instagram-daily-fallback',
          brandId: policy?.setupBrandId ?? null,
          canCancel: false,
          title:
            outcome === 'REEL_PUBLISHED'
              ? ideaTitle
                ? `Instagram Reel joylandi: ${ideaTitle}`
                : 'Bugungi Instagram Reel joylandi'
              : outcome === 'AUTO_POST_PUBLISHED'
                ? 'Avtomatik rasmli Instagram post joylandi'
                : 'Instagram Reel / avto rasmli post (yuklanmasa)',
          failureReason: outcome === 'FAILED' ? outcomeDetail : undefined,
          scheduledAt: fallbackAt,
          status:
            outcome === 'REEL_PUBLISHED' || outcome === 'AUTO_POST_PUBLISHED'
              ? 'completed'
              : outcome === 'FAILED'
                ? 'failed'
                : igPaused
                  ? 'paused'
                  : 'scheduled',
          assignedAgent: 'Instagram Publisher',
          platform: 'instagram',
        });
      }
    }

    return {
      timezone,
      schedulerEnabled: process.env.ENABLE_LOCAL_SCHEDULER === 'true',
      tasks: [
        ...combinedSlots.map(slot => {
          const isUpcoming = ['PLANNED', 'WAITING'].includes(slot.status);
          let resolvedDraftId: string | null = slot.draftId ?? null;
          const pinned = Boolean(slot.draftId);
          if (!resolvedDraftId && isUpcoming) {
            const q = upcomingQueueByPlatform.get(slot.platform) ?? [];
            const idx = queueCursor.get(slot.platform) ?? 0;
            if (idx < q.length) {
              resolvedDraftId = q[idx];
              queueCursor.set(slot.platform, idx + 1);
            }
          }
          const meta = resolvedDraftId ? draftMeta.get(resolvedDraftId) : undefined;
          return {
            id: slot.id,
            kind: 'publication-slot',
            brandId: slot.brandId,
            canCancel: false,
            draftId: resolvedDraftId,
            pinned,
            mediaStatus: meta?.mediaStatus,
            title: meta?.title ||
              (slot.status === 'SKIPPED' ? 'Nashr uchun tayyor qoralama topilmadi' :
                ['CLAIMED', 'REVIEW_REQUIRED'].includes(slot.status) ? 'Nashr natijasini tekshirish kerak' : 'Nashr vaqti'),
            failureReason: issuesBySlot.get(`scheduled-post:${slot.id}`),
            scheduledAt: slot.scheduledAt,
            status: slot.status === 'PUBLISHED' ? 'completed' :
              slot.status === 'PAUSED' ? 'paused' :
              slot.status === 'CLAIMED' ? 'deferred' :
              ['PLANNED', 'WAITING'].includes(slot.status) ? 'scheduled' : 'failed',
            assignedAgent: 'Publisher',
            platform: slot.platform,
          };
        }),
        ...instagramDailyTasks,
        ...jobs.map((job) => ({
          id: job.id,
          kind: job.kind,
          canCancel: job.status === 'WAITING' || job.status === 'READY',
          brandId: job.brandId,
          title:
            job.kind === 'research'
              ? 'Source collection'
              : (job.task ?? job.kind),
          scheduledAt: job.runAt,
          status: scheduleStatus[job.status],
          assignedAgent: assigned.get(job.agentId ?? '') ?? 'Atlas',
          platform: job.kind === 'publish-telegram' ? 'telegram' : 'internal',
        })),
        ...tasks.map((task) => ({
          id: task.id,
          workflowId: task.workflowId,
          brandId: task.workflow.brandId,
          objective: task.workflow.objective,
          priority: task.priority,
          dependencies: task.dependencies,
          deliverable: task.deliverable,
          approvalRequired: task.status === 'WAITING_APPROVAL',
          title: task.description,
          scheduledAt: task.runAt,
          status: scheduleStatus[task.status],
          assignedAgent: assigned.get(task.agentId) ?? 'Atlas',
          platform: this.plannerPlatform(task.workflow.intelligence),
        })),
      ],
    };
  }

  private plannerPlatform(config: unknown) {
    if (config && typeof config === 'object' && 'channel' in config &&
        (config.channel === 'telegram' || config.channel === 'instagram'))
      return config.channel;
    return 'internal';
  }

  async overview() {
    const [agents, runs, jobs, drafts, providers, policy, pausedBrands] =
      await Promise.all([
        this.db.agent.findMany({
          select: {
            id: true,
            name: true,
            catalogKey: true,
            status: true,
            model: true,
            roleSpec: true,
          },
        }),
        this.db.agentRun.findMany({
          select: {
            id: true,
            agentId: true,
            status: true,
            provider: true,
            model: true,
            createdAt: true,
            completedAt: true,
          },
          orderBy: { createdAt: 'desc' },
          take: 50,
        }),
        this.db.scheduledJob.findMany({
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
        this.db.contentDraft.count(),
        this.reports.providers(),
        this.db.automationPolicy.findUnique({ where: { id: 'owner' } }),
        this.db.brandOffice.findMany({
          where: { paused: true },
          select: { brandId: true },
        }),
      ]);
    const since = new Date(Date.now() - 30 * 86400000);
    const measurements = await this.db.$queryRaw<
      Array<{
        agentId: string;
        completed: number;
        failed: number;
        deferred: number;
        durationMs: number | null;
      }>
    >`
      SELECT "agentId", COUNT(*) FILTER (WHERE status = 'COMPLETED')::int AS completed,
        COUNT(*) FILTER (WHERE status IN ('FAILED','BLOCKED'))::int AS failed,
        COUNT(*) FILTER (WHERE status = 'DEFERRED')::int AS deferred,
        AVG(EXTRACT(EPOCH FROM ("completedAt" - "createdAt")) * 1000)
          FILTER (WHERE status = 'COMPLETED')::double precision AS "durationMs"
      FROM "AgentRun" WHERE "createdAt" >= ${since} GROUP BY "agentId"
    `;
    const activities = await Promise.all(
      agents.map(async (agent) => {
        const [open, finished, recentRuns, revised] = await Promise.all([
          this.db.workflowTask.findMany({
            where: {
              agentId: agent.id,
              status: { notIn: ['COMPLETED', 'CANCELLED'] },
            },
            orderBy: [{ priority: 'desc' }, { runAt: 'asc' }],
            take: 10,
            include: {
              workflow: { select: { officeManaged: true, brandId: true } },
            },
          }),
          this.db.workflowTask.findMany({
            where: { agentId: agent.id, status: 'COMPLETED' },
            orderBy: { runAt: 'desc' },
            take: 5,
            select: {
              id: true,
              workflowId: true,
              description: true,
              runId: true,
              deliverable: true,
            },
          }),
          this.db.agentRun.findMany({
            where: { agentId: agent.id },
            orderBy: { createdAt: 'desc' },
            take: 5,
            select: {
              id: true,
              task: true,
              status: true,
              provider: true,
              model: true,
              createdAt: true,
              completedAt: true,
            },
          }),
          this.db.workflowTask.count({
            where: {
              agentId: agent.id,
              revisions: { gt: 0 },
              events: { some: { createdAt: { gte: since } } },
            },
          }),
        ]);
        const active = open.find(({ status }) => status === 'RUNNING');
        const assigned =
          active ??
          open.find(({ status }) =>
            [
              'QUEUED',
              'DEFERRED',
              'WAITING_DEPENDENCY',
              'PAUSED',
              'WAITING_APPROVAL',
            ].includes(status),
          );
        const baseOperation = active?.reviewRunId
          ? 'reviewing'
          : active
            ? 'running'
            : assigned &&
                  (policy?.emergencyStop ||
                    policy?.officePaused ||
                    (assigned.workflow.officeManaged &&
                      pausedBrands.some(
                        ({ brandId }) => brandId === assigned.workflow.brandId,
                      )))
                ? 'paused'
                : assigned?.detail === 'A dependency requires review'
                  ? 'blocked'
                  : assigned?.status === 'WAITING_DEPENDENCY'
                    ? 'queued'
                    : assigned?.status === 'WAITING_APPROVAL'
                      ? 'blocked'
                      : (assigned?.status.toLowerCase() ??
                        open[0]?.status.toLowerCase() ??
                        recentRuns.find(run => run.status !== 'RUNNING')?.status.toLowerCase() ??
                        'idle');
        const activeRequests = this.router.activeRequestCount(agent.id);
        const operation = activeRequests > 0 ? 'running' : agent.status === 'INACTIVE' ? 'inactive' : !assigned && open.length === 0 && ['completed', 'cancelled'].includes(baseOperation) ? 'idle' : baseOperation;
        return {
          ...agent,
          operation,
          activeRequests,
          assigned,
          open,
          finished,
          recentRuns,
          metrics:
            measurements.find(({ agentId }) => agentId === agent.id) ?? null,
          revised,
          lastActivity:
            recentRuns[0]?.completedAt ?? recentRuns[0]?.createdAt ?? null,
        };
      }),
    );
    return {
      agents: activities,
      runs,
      jobs,
      providers,
      totalDrafts: drafts,
      generatedAt: new Date(),
      schedulerEnabled: process.env.ENABLE_LOCAL_SCHEDULER === 'true',
      emergencyStop: policy?.emergencyStop ?? false,
      officePaused: policy?.officePaused ?? false,
      timezone: ownerTimezone(),
    };
  }

  async pinSlotDraft(slotId: string, draftId: string | null) {
    const match = /^([^:]+):(telegram|instagram):(\d{4}-\d{2}-\d{2}):(\d{2}:\d{2})$/.exec(slotId);
    if (!match) throw new BadRequestException('Invalid publication slot ID');
    const [, brandId, platform, day, clock] = match;
    const timezone = ownerTimezone();
    const scheduledAt = localTime(day, clock, timezone);
    if (!scheduledAt) throw new BadRequestException('Invalid slot schedule time');

    if (draftId) {
      const draft = await this.db.contentDraft.findUnique({
        where: { id: draftId },
        select: { id: true, platform: true },
      });
      if (!draft) throw new NotFoundException('Draft not found');
      if (draft.platform && draft.platform !== platform) {
        throw new BadRequestException('Draft platform does not match slot platform');
      }
    }

    const existing = await this.db.scheduledPublicationSlot.findUnique({
      where: { id: slotId },
      select: { status: true },
    });
    if (existing && existing.status === 'PUBLISHED') {
      throw new BadRequestException('Cannot change draft for an already published slot');
    }

    return this.db.scheduledPublicationSlot.upsert({
      where: { id: slotId },
      update: { draftId },
      create: {
        id: slotId,
        brandId,
        platform,
        scheduledAt,
        status: 'WAITING',
        draftId,
      },
    });
  }

  async items(includeArchived = false) {
    return this.db.officeInboxItem.findMany({
      where: {
        status: includeArchived ? 'archived' : { not: 'archived' },
        OR: [{ snoozedUntil: null }, { snoozedUntil: { lte: new Date() } }],
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: {
        id: true,
        kind: true,
        priority: true,
        title: true,
        message: true,
        origin: true,
        reference: true,
        nextAction: true,
        status: true,
        createdAt: true,
      },
    });
  }

  async item(id: string) {
    const item = await this.db.officeInboxItem.findUnique({ where: { id } });
    if (!item) throw new NotFoundException('Inbox item unavailable');
    return item;
  }

  async updateItem(id: string, dto: OfficeInboxDto) {
    const snoozedUntil = dto.snoozedUntil ? new Date(dto.snoozedUntil) : null;
    if (
      snoozedUntil &&
      (+snoozedUntil <= Date.now() ||
        +snoozedUntil > Date.now() + 30 * 86400000)
    )
      throw new BadRequestException('Snooze must end within 30 days');
    const result = await this.db.officeInboxItem.updateMany({
      where: { id },
      data: { status: dto.status, snoozedUntil },
    });
    if (!result.count) throw new NotFoundException('Inbox item unavailable');
    return this.item(id);
  }

  async bulkUpdateItems(ids: string[], status: 'read' | 'resolved' | 'archived') {
    if (!Array.isArray(ids) || ids.length === 0) return { updated: 0 };
    const unique = [...new Set(ids)].slice(0, 100);
    const result = await this.db.officeInboxItem.updateMany({
      where: { id: { in: unique } },
      data: { status, snoozedUntil: null },
    });
    return { updated: result.count };
  }

  async inbox() {
    const [jobs, publications, approvals, proposals, items] = await Promise.all(
      [
        this.db.scheduledJob.findMany({
          where: {
            status: { in: ['FAILED', 'DEFERRED', 'UNKNOWN', 'PARTIAL'] },
          },
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
        this.db.publication.findMany({
          where: {
            status: { in: ['FAILED', 'UNCERTAIN', 'PENDING', 'PUBLISHING'] },
          },
          include: { attempts: { orderBy: { sequence: 'desc' }, take: 1 } },
          orderBy: { createdAt: 'desc' },
          take: 30,
        }),
        this.db.approval.findMany({
          where: { status: 'PENDING', expiresAt: { gt: new Date() } },
          select: { id: true, action: true, reason: true, expiresAt: true },
          take: 30,
        }),
        this.db.atlasActionProposal.findMany({
          where: { status: 'PENDING', expiresAt: { gt: new Date() } },
          take: 30,
        }),
        this.items(),
      ],
    );
    return { jobs, publications, approvals, proposals, items };
  }
}
