import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { Prisma, ScheduledJob } from '../generated/prisma/client';
import { ModelRouterService } from '../model-router/model-router.service';
import {
  localDay,
  localTime,
  ownerTimezone,
} from '../atlas-command/owner-intent';

const blockers = ['FAILED', 'INTERRUPTED', 'DEFERRED'] as const;
const draftFields = {
  id: true,
  topic: true,
  platform: true,
  updatedAt: true,
  automaticHold: true,
  opportunityId: true,
  activeImageId: true,
  publishingTaskId: true,
} satisfies Prisma.ContentDraftSelect;

@Injectable()
export class OfficeReportsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly router: ModelRouterService,
  ) {}

  async reserve(brandId: string, now = new Date(), platform?: string) {
    const settings = await this.db.brandOffice.findUnique({
      where: { brandId },
    });
    const channel = platform ?? settings?.channel ?? null;
    const day = localDay(now);
    const since = new Date(+now - (settings?.freshnessDays ?? 7) * 86400000);
    const [drafts, opportunities] = await Promise.all([
      this.db.$queryRaw<
        Array<{
          id: string;
          topic: string;
          opportunityId: string | null;
          platform: string | null;
        }>
      >`
        SELECT d.id, d.topic, d."opportunityId", d.platform
        FROM "ContentDraft" d JOIN "AgentRun" r ON r.id = d."copyRunId"
        LEFT JOIN "ContentOpportunity" o ON o.id = d."opportunityId"
        WHERE r."brandId" = ${brandId} AND d."productionTaskId" IS NOT NULL
          AND NOT d."automaticHold" AND d."createdAt" >= ${since}
          AND (${channel}::text IS NULL OR d.platform = ${channel})
          AND (d."opportunityId" IS NULL OR (o."startDate" <= ${day} AND o."endDate" >= ${day}))
          AND NOT EXISTS (SELECT 1 FROM "Publication" p WHERE p."draftId" = d.id)
        ORDER BY d."updatedAt" DESC
      `,
      this.db.contentOpportunity.findMany({
        where: {
          brandId,
          createdAt: { gte: since },
          startDate: { lte: day },
          endDate: { gte: day },
          evidenceIds: { isEmpty: false },
          ...(channel
            ? { platform: { in: [channel, 'general'] } }
            : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
    ]);
    const score = (item: (typeof opportunities)[number]) => {
      const topic = (item.topic + ' ' + item.angle).toLowerCase();
      const preferredTopic = settings?.priorityTopics.some(
        (value) => value.trim() && topic.includes(value.trim().toLowerCase()),
      );
      const preferredFormat = settings?.preferredFormats.some(
        (value) => value.trim().toLowerCase() === item.format.toLowerCase(),
      );
      // A longer reviewed editorial window is a proxy for reuse potential.
      const longWindow =
        Date.parse(item.endDate) - Date.parse(item.startDate) >= 14 * 86400000;
      return (
        Number(!!preferredTopic) +
        Number(!!preferredFormat) +
        Number(!!settings?.preferEvergreen && longWindow)
      );
    };
    opportunities.sort((left, right) =>
      Number(right.urgent) - Number(left.urgent) || score(right) - score(left),
    );
    return { settings, drafts, opportunities };
  }

  async providers() {
    const quota = await this.db.providerQuota.findMany();
    const now = Date.now();
    return this.router.configuration().map((provider) => {
      const usage = quota.find((item) => item.provider === provider.provider);
      return {
        ...provider,
        cooldownUntil: usage?.cooldownUntil ?? null,
        recentReservations:
          usage?.requests.filter((at) => +at > now - 3600000).length ?? 0,
        status:
          !provider.enabled || !provider.fundingVerified
            ? 'unverified'
            : usage?.cooldownUntil && +usage.cooldownUntil > now
              ? 'cooldown'
              : 'configured',
      };
    });
  }

  async report(
    weekly: boolean,
    brandId: string | null,
    now = new Date(),
    uz = false,
  ) {
    const since =
      localTime(localDay(now, weekly ? -6 : 0), '00:00') ??
      new Date(+now - (weekly ? 7 : 1) * 86400000);
    const end =
      localTime(localDay(now, weekly ? 8 : 1), '00:00') ??
      new Date(+now + (weekly ? 8 : 1) * 86400000);
    const scope = brandId ? { brandId } : {};
    const [
      tasks,
      jobs,
      approvalCount,
      providers,
      opportunities,
      drafts,
      assets,
      publications,
      metrics,
      feedbackCount,
    ] = await Promise.all([
      this.db.workflowTask.findMany({
        where: {
          workflow: scope,
          OR: [
            { runAt: { gte: since, lt: end } },
            {
              status: {
                in: [...blockers, 'WAITING_APPROVAL', 'PAUSED', 'RUNNING'],
              },
            },
            { events: { some: { createdAt: { gte: since } } } },
          ],
        },
        select: {
          id: true,
          workflowId: true,
          agentId: true,
          description: true,
          status: true,
          detail: true,
          runAt: true,
          deliverable: true,
          revisions: true,
        },
        orderBy: { runAt: 'desc' },
        take: 100,
      }),
      this.db.scheduledJob.findMany({
        where: { ...scope, runAt: { gte: since, lt: end } },
        select: { id: true, kind: true, task: true, status: true, runAt: true },
        orderBy: { runAt: 'asc' },
        take: 40,
      }),
      this.db.approval.count({
        where: { status: 'PENDING', expiresAt: { gt: now } },
      }),
      this.providers(),
      this.db.contentOpportunity.findMany({
        where: {
          ...scope,
          createdAt: { gte: since },
          endDate: { gte: localDay(now) },
        },
        select: {
          id: true,
          topic: true,
          evidenceIds: true,
          rationale: true,
          risks: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 8,
      }),
      brandId
        ? this.db.$queryRaw<
            Array<{
              id: string;
              topic: string;
              platform: string | null;
              activeImageId: string | null;
            }>
          >`
        SELECT d.id, d.topic, d.platform, d."activeImageId" FROM "ContentDraft" d
        JOIN "AgentRun" r ON r.id = d."copyRunId"
        WHERE r."brandId" = ${brandId} AND d."createdAt" >= ${since}
        ORDER BY d."updatedAt" DESC LIMIT 12
      `
        : this.db.contentDraft.findMany({
            where: { updatedAt: { gte: since } },
            select: draftFields,
            orderBy: { updatedAt: 'desc' },
            take: 12,
          }),
      this.db.studioProject.findMany({
        where: { ...scope, archived: false, updatedAt: { gte: since } },
        select: { id: true, kind: true, title: true, updatedAt: true },
        take: 12,
      }),
      this.db.$queryRaw<
        Array<{
          id: string;
          draftId: string;
          topic: string;
          platform: string;
          publishedAt: Date;
        }>
      >`
        SELECT p.id, p."draftId", d.topic, p.platform, p."publishedAt" FROM "Publication" p
        JOIN "ContentDraft" d ON d.id = p."draftId" JOIN "AgentRun" r ON r.id = d."copyRunId"
        WHERE p.status = 'PUBLISHED' AND p."publishedAt" >= ${since}
          AND (${brandId}::text IS NULL OR r."brandId" = ${brandId})
        ORDER BY p."publishedAt" DESC LIMIT 50
      `,
      this.db.$queryRaw<
        Array<{
          draftId: string;
          topic: string;
          platform: string;
          source: string;
          views: number | null;
          reactions: number | null;
          comments: number | null;
          shares: number | null;
          capturedAt: Date;
        }>
      >`
        SELECT DISTINCT ON (m."draftId", m.platform) m."draftId", d.topic, m.platform, m.source, m.views,
          m.reactions, m.comments, m.shares, m."capturedAt" FROM "ContentMetric" m
        JOIN "ContentDraft" d ON d.id = m."draftId" JOIN "AgentRun" r ON r.id = d."copyRunId"
        WHERE m."capturedAt" >= ${since} AND (${brandId}::text IS NULL OR r."brandId" = ${brandId})
        ORDER BY m."draftId", m.platform, m."capturedAt" DESC LIMIT 50
      `,
      this.db.communitySignal.count({
        where: { ...scope, createdAt: { gte: since } },
      }),
    ]);
    const issues = tasks.filter(
      ({ status, detail }) =>
        blockers.some((item) => item === status) ||
        detail === 'A dependency requires review',
    );
    const assignments = new Map<
      string,
      { completed: number; issues: number; revised: number }
    >();
    for (const task of tasks) {
      const count = assignments.get(task.agentId) ?? {
        completed: 0,
        issues: 0,
        revised: 0,
      };
      if (task.status === 'COMPLETED') count.completed++;
      if (issues.includes(task)) count.issues++;
      if (task.revisions) count.revised++;
      assignments.set(task.agentId, count);
    }
    const repeatedIssues = [...assignments].filter(
      ([, count]) => count.issues >= 2,
    );
    const recommendations = [
      ...(issues.length
        ? [
            uz
              ? 'Xatolik va kechikishlarni bog‘liq ishlarni boshlashdan oldin tekshiring.'
              : 'Review failed or deferred assignments before adding dependent work.',
          ]
        : []),
      ...(approvalCount
        ? [
            uz
              ? 'Kutilayotgan tasdiqlarni ko‘rib chiqing.'
              : 'Review pending owner approvals.',
          ]
        : []),
      ...(weekly && !metrics.length
        ? [
            uz
              ? 'Kontent natijasini baholashdan oldin kanal ko‘rsatkichlarini kiriting.'
              : 'Record channel metrics before drawing conclusions about editorial performance.',
          ]
        : []),
      ...(weekly && opportunities.length
        ? [
            uz
              ? 'Keyingi hafta uchun dalillarga tayangan mavzularni saralang.'
              : 'Review fresh evidence-backed opportunities for next week’s editorial priorities.',
          ]
        : []),
      ...(weekly && repeatedIssues.length
        ? [
            uz
              ? 'Takroriy muammolar sababini vazifalar tarixida tekshiring.'
              : 'Review the task history for repeated blockers and propose a workflow or prompt improvement for owner review.',
          ]
        : []),
    ];
    const experiments =
      weekly && metrics.length
        ? [
            {
              hypothesis: uz
                ? 'Bir xil platformada format o‘zgarishi auditoriya reaksiyasiga ta’sir qilishi mumkin.'
                : 'Changing format on the same platform may affect audience response.',
              measurement: uz
                ? 'O‘xshash mavzularni bir xil kuzatuv muddatida taqqoslang.'
                : 'Compare reactions and views for similar topics after the same observation period.',
              baselineDraftIds: metrics
                .slice(0, 5)
                .map(({ draftId }) => draftId),
            },
          ]
        : [];
    return {
      brandId,
      timezone: ownerTimezone(),
      since,
      generatedAt: now,
      approvalCount,
      providers,
      completed: tasks.filter(({ status }) => status === 'COMPLETED'),
      planned: tasks.filter(
        ({ status }) => !['COMPLETED', 'CANCELLED'].includes(status),
      ),
      jobs,
      opportunities,
      drafts,
      assets,
      publications,
      metrics,
      issues,
      feedbackRecords: feedbackCount,
      recommendations,
      experiments,
      agentObservations: [...assignments].map(([agentId, counts]) => ({
        agentId,
        ...counts,
      })),
    };
  }

  async saveReport(job: ScheduledJob, tx: Prisma.TransactionClient) {
    const weekly = job.kind === 'meeting';
    const uz = job.officeLanguage === 'uz';
    const report = await this.report(weekly, job.brandId, new Date(), uz);
    const title = weekly
      ? uz
        ? 'Haftalik ko‘rib chiqish'
        : 'Weekly review'
      : uz
        ? 'Kunlik hisobot'
        : 'Daily briefing';
    const message = uz
      ? `${report.completed.length} ta bajarilgan ish, ${report.planned.length} ta ochiq topshiriq, ${report.drafts.length} ta yangilangan qoralama, ${report.issues.length} ta muammo. Tasdiqlash kutilmoqda: ${report.approvalCount}.`
      : `${report.completed.length} completed assignments, ${report.planned.length} open assignments, ${report.drafts.length} updated drafts, ${report.issues.length} issues and ${report.approvalCount} pending approvals.`;
    return tx.officeInboxItem.upsert({
      where: { dedupeKey: 'report:' + job.id },
      update: {},
      create: {
        dedupeKey: 'report:' + job.id,
        kind: weekly ? 'meeting' : 'briefing',
        priority: 'normal',
        title,
        message,
        origin: 'Atlas',
        reference: job.id,
        evidence: JSON.parse(JSON.stringify(report)) as Prisma.InputJsonValue,
        nextAction: uz
          ? 'Ochiq vazifalar va tasdiqlarni ko‘rib chiqing.'
          : 'Review open assignments and pending approvals.',
      },
    });
  }

  async alerts(now = new Date()) {
    const recent = new Date(+now - 7 * 86400000);
    const [
      tasks,
      jobs,
      publications,
      opportunities,
      approvals,
      sources,
      cooldowns,
    ] = await Promise.all([
      this.db.workflowTask.findMany({
        where: {
          events: { some: { createdAt: { gte: recent } } },
          OR: [
            { status: { in: [...blockers] } },
            {
              status: 'WAITING_DEPENDENCY',
              detail: 'A dependency requires review',
            },
          ],
        },
        select: {
          id: true,
          agentId: true,
          status: true,
          description: true,
          detail: true,
          workflowId: true,
        },
        take: 30,
      }),
      this.db.scheduledJob.findMany({
        where: {
          completedAt: { gte: recent },
          status: { in: ['FAILED', 'PARTIAL', 'UNKNOWN', 'DEFERRED'] },
        },
        select: { id: true, kind: true, status: true, summary: true },
        take: 20,
      }),
      this.db.publication.findMany({
        where: {
          OR: [
            { status: 'UNCERTAIN' },
            { status: 'FAILED', createdAt: { gte: recent } },
          ],
        },
        select: { id: true, status: true, platform: true, draftId: true },
        take: 20,
      }),
      this.db.contentOpportunity.findMany({
        where: { createdAt: { gte: recent }, endDate: { gte: localDay(now) } },
        orderBy: { createdAt: 'desc' },
        take: 12,
      }),
      this.db.approval.findMany({
        where: { status: 'PENDING', expiresAt: { gt: now } },
        select: { id: true, action: true, reason: true },
        take: 20,
      }),
      this.db.researchSource.findMany({
        where: {
          enabled: true,
          failures: { gte: 2 },
          lastAttemptAt: { gte: recent },
        },
        select: { id: true, name: true, failures: true, nextAttemptAt: true },
        orderBy: { lastAttemptAt: 'desc' },
        take: 10,
      }),
      this.db.providerQuota.findMany({
        where: { cooldownUntil: { gt: now } },
        select: { provider: true, cooldownUntil: true },
      }),
    ]);
    const notices: Prisma.OfficeInboxItemCreateManyInput[] = [
      ...sources.map((source) => ({
        dedupeKey: 'source-unavailable:' + source.id,
        kind: 'issue',
        priority: 'normal',
        title: source.name,
        message: 'An enabled source has failed multiple collection attempts.',
        origin: 'Research',
        reference: source.id,
        evidence: {
          failures: source.failures,
          retryAfter: source.nextAttemptAt?.toISOString() ?? null,
        },
        nextAction: 'Check the source address and validation status.',
      })),
      ...cooldowns.map(({ provider, cooldownUntil }) => ({
        dedupeKey: `provider-cooldown:${provider}:${localDay(now)}`,
        kind: 'issue',
        priority: 'normal',
        title: provider + ' cooldown',
        message: 'The router is deferring requests to this provider.',
        origin: 'Model Router',
        reference: provider,
        evidence: { cooldownUntil: cooldownUntil?.toISOString() ?? null },
        nextAction:
          'Review provider availability before retrying a deferred assignment.',
      })),
      ...tasks.map((task) => ({
        dedupeKey: `task:${task.id}:${task.status}`,
        kind: 'issue',
        priority: task.status === 'DEFERRED' ? 'normal' : 'high',
        title: task.description,
        message: task.detail ?? task.status,
        origin: task.agentId,
        reference: task.workflowId,
        nextAction: 'Inspect the workflow and its dependencies.',
      })),
      ...jobs.map((job) => ({
        dedupeKey: 'job:' + job.id,
        kind: 'issue',
        priority: job.status === 'UNKNOWN' ? 'high' : 'normal',
        title: job.kind + ' · ' + job.status,
        message: job.summary?.slice(0, 700) ?? job.status,
        origin: 'Scheduler',
        reference: job.id,
        nextAction: 'Review the job before rescheduling.',
      })),
      ...publications.map((publication) => ({
        dedupeKey: `publication:${publication.id}:${publication.status}`,
        kind: 'crisis',
        priority: publication.status === 'UNCERTAIN' ? 'critical' : 'high',
        title: `${publication.platform} publication · ${publication.status}`,
        message:
          publication.status === 'UNCERTAIN'
            ? 'The external outcome requires reconciliation.'
            : 'A publication attempt failed.',
        origin: 'Publishing',
        reference: publication.id,
        evidence: publication,
        nextAction:
          'Inspect the publication attempt in the existing recovery panel.',
      })),
      ...opportunities.map((item) => ({
        dedupeKey: 'opportunity:' + item.id,
        kind: 'opportunity',
        priority: 'normal',
        title: item.topic,
        message: item.rationale,
        origin: 'Market Intelligence',
        reference: item.id,
        evidence: {
          ids: item.evidenceIds,
          risks: item.risks,
          angle: item.angle,
        },
        nextAction:
          'Inspect the cited evidence and decide whether to prepare a draft.',
      })),
      ...approvals.map((item) => ({
        dedupeKey: 'approval:' + item.id,
        kind: 'approval',
        priority: 'high',
        title: item.action,
        message: item.reason,
        origin: 'Approvals',
        reference: item.id,
        nextAction: 'Open the pending approval and review the proposed change.',
      })),
    ];
    if (notices.length)
      await this.db.officeInboxItem.createMany({
        data: notices,
        skipDuplicates: true,
      });
  }
}
