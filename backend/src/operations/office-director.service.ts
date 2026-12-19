import { setupSlotCount, channelSchedules, parseSetupReserveTask } from './channel-schedules';
import { setupWorkflowBudget } from './office-schedule';
import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  localDay,
  localTime,
  ownerTimezone,
} from '../atlas-command/owner-intent';
import { DatabaseService } from '../database/database.service';
import type { ScheduledJob } from '../generated/prisma/client';
import { WorkflowService } from '../orchestration/workflow.service';
import { AutonomyService } from '../publishing/autonomy.service';
import { OfficeReportsService } from './office-reports.service';
import type {
  BrandOfficeDto,
  BrandOnboardingDto,
  OfficeScheduleDto,
} from './office.dto';

@Injectable()
export class OfficeDirectorService {
  constructor(
    private readonly db: DatabaseService,
    private readonly workflows: WorkflowService,
    private readonly reports: OfficeReportsService,
    private readonly autonomy: AutonomyService,
  ) {}

  async pause(paused: boolean) {
    await this.autonomy.getPolicy();
    return this.db.$transaction(async (tx) => {
      const previous = await this.autonomy.lock(tx);
      if (!paused && !previous.setupCompleted) {
        throw new ForbiddenException(
          'Complete workspace setup before starting the AI team.',
        );
      }
      if (previous.officePaused === paused) return previous;
      const policy = await tx.automationPolicy.update({
        where: { id: 'owner' },
        data: { officePaused: paused },
      });
      await tx.auditLog.create({
        data: {
          actor: 'owner',
          action: paused ? 'office.paused' : 'office.resumed',
          targetId: 'owner',
          details: { paused },
        },
      });
      return policy;
    });
  }

  async workPlan(
    weekly: boolean,
    brandId: string,
    language: 'en' | 'uz',
    now = new Date(),
  ) {
    const { settings, drafts, opportunities } = await this.reports.reserve(
      brandId,
      now,
    );
    if (!settings || settings.paused || !settings.dailyWorkflowBudget)
      return {
        brandId,
        jobs: [],
        reason:
          'Configure and unpause the brand office with an activity budget.',
      };

    const jobs: ScheduledJob[] = [];
    const day = localDay(now, weekly ? 1 : 0);
    const clock = weekly ? '09:00' : '17:00';
    const scheduled = localTime(day, clock);
    if (!scheduled || scheduled <= now)
      return {
        brandId,
        jobs,
        reason: 'Today’s preparation window has closed.',
      };
    if (drafts.length >= settings.reserveTarget)
      return {
        brandId,
        jobs,
        reason: 'The reviewed draft reserve meets its target.',
      };
    const used = await this.db.contentDraft.findMany({
      where: { opportunityId: { in: opportunities.map(({ id }) => id) } },
      select: { opportunityId: true },
    });
    const reusable = opportunities.some(
      ({ id }) => !used.some(({ opportunityId }) => opportunityId === id),
    );
    const sources = reusable
      ? 0
      : await this.db.researchSource.count({ where: { enabled: true } });
    if (!reusable && sources === 0)
      return {
        brandId,
        jobs,
        reason: 'No fresh unused reviewed opportunities or enabled sources.',
      };
    const job = await this.schedule(
      {
        kind: reusable ? 'reserve' : 'opportunities',
        brandId,
        day,
        clock,
        repeatDays: 0,
        language,
      },
      now,
    );
    jobs.push(job);
    return {
      brandId,
      jobs,
      reason: reusable
        ? 'Prepare from a reviewed opportunity.'
        : 'Review fresh source evidence for an editorial opportunity.',
    };
  }

  async configure(brandId: string, { revision, ...settings }: BrandOfficeDto) {
    await this.autonomy.getPolicy();
    return this.db.$transaction(async (tx) => {
      await this.autonomy.lock(tx);
      const brand = await tx.brandProfile.findUnique({
        where: { id: brandId },
        select: { id: true },
      });
      if (!brand) throw new NotFoundException('Brand unavailable');
      const current = await tx.brandOffice.findUnique({ where: { brandId } });
      if ((current?.revision ?? 0) !== revision)
        throw new ConflictException('Brand office settings changed');
      const saved = await tx.brandOffice.upsert({
        where: { brandId },
        create: { brandId, ...settings },
        update: { ...settings, revision: { increment: 1 } },
      });
      await tx.auditLog.create({
        data: {
          actor: 'owner',
          action: 'office.brand.configured',
          targetId: brandId,
          details: {
            revision: saved.revision,
            mode: saved.mode,
            paused: saved.paused,
          },
        },
      });
      return saved;
    });
  }

  async schedule(dto: OfficeScheduleDto, now = new Date()) {
    const timezone = ownerTimezone();
    const runAt = localTime(dto.day, dto.clock, timezone);
    if (!runAt || runAt <= now || +runAt > +now + 366 * 86400000)
      throw new BadRequestException(
        'Schedule requires an unambiguous future local time',
      );
    if (
      (['opportunities', 'reserve', 'creative'].includes(dto.kind) ||
        dto.kind.startsWith('growth-')) &&
      !dto.brandId
    )
      throw new BadRequestException(
        'Brand ID required for this responsibility',
      );
    if (
      dto.brandId &&
      !(await this.db.brandProfile.count({ where: { id: dto.brandId } }))
    )
      throw new NotFoundException('Brand unavailable');
    if (
      dto.kind === 'creative' &&
      (dto.repeatDays ||
        !(await this.db.studioProject.count({
          where: {
            id: dto.objective ?? '',
            brandId: dto.brandId,
            archived: false,
          },
        })))
    )
      throw new BadRequestException(
        'A one-time creative schedule requires an existing project for this brand',
      );
    const identity = this.scheduleIdentity(dto, timezone);
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(723012659)`;
      const current = await tx.scheduledJob.findFirst({
        where: {
          officeKey: { startsWith: identity + ':' },
          status: { in: ['WAITING', 'READY', 'RUNNING'] },
        },
      });
      if (current) return current;
      const key = identity + ':' + runAt.toISOString();
      return tx.scheduledJob.upsert({
        where: { officeKey: key },
        update: {},
        create: {
          officeKey: key,
          kind: dto.kind,
          task: dto.objective?.trim(),
          brandId: dto.brandId,
          runAt,
          autoRun: true,
          repeatDailyTimezone: timezone,
          officeClock: dto.clock,
          officeRepeatDays: dto.repeatDays,
          officeLanguage: dto.language,
        },
      });
    });
  }

  private scheduleIdentity(dto: OfficeScheduleDto, timezone: string) {
    return createHash('sha256')
      .update(
        JSON.stringify([
          dto.kind,
          dto.brandId ?? null,
          dto.repeatDays,
          timezone,
          dto.clock,
          dto.repeatDays === 1
            ? null
            : dto.repeatDays === 7
              ? new Date(dto.day + 'T00:00:00Z').getUTCDay()
              : dto.day,
          dto.objective?.trim().toLowerCase() || null,
          dto.kind === 'research' ? null : dto.language,
        ]),
      )
      .digest('hex');
  }

  async move(id: string, runAt: Date) {
    return this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(723012659)`;
      const job = await tx.scheduledJob.findUnique({ where: { id } });
      if (!job || job.kind === 'publish-telegram' || runAt <= new Date())
        throw new ConflictException('Schedule is not eligible for this change');
      const timezone = job.repeatDailyTimezone ?? ownerTimezone();
      const clock = new Intl.DateTimeFormat('sv-SE', {
        timeZone: timezone,
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(runAt);
      let officeKey: string | undefined;
      if (job.officeKey) {
        const identity = this.scheduleIdentity(
          {
            kind: job.kind as OfficeScheduleDto['kind'],
            day: localDay(runAt, 0, timezone),
            clock,
            brandId: job.brandId ?? undefined,
            objective: job.task ?? undefined,
            repeatDays: job.officeRepeatDays ?? 0,
            language: job.officeLanguage === 'uz' ? 'uz' : 'en',
          },
          timezone,
        );
        officeKey = identity + ':' + runAt.toISOString();
        const duplicate = await tx.scheduledJob.findFirst({
          where: {
            id: { not: id },
            OR: [
              { officeKey },
              {
                officeKey: { startsWith: identity + ':' },
                status: { in: ['WAITING', 'READY', 'RUNNING'] },
              },
            ],
          },
        });
        if (duplicate)
          throw new ConflictException(
            'A matching responsibility already exists',
          );
      }
      const changed = await tx.scheduledJob.updateMany({
        where: { id, status: { in: ['WAITING', 'READY'] } },
        data: { runAt, status: 'WAITING', officeClock: clock, officeKey },
      });
      if (!changed.count)
        throw new ConflictException('Schedule is not eligible for this change');
      return tx.scheduledJob.findUniqueOrThrow({ where: { id } });
    });
  }

  async blackout(startsAt: Date, endsAt: Date) {
    if (
      !Number.isFinite(+startsAt) ||
      !Number.isFinite(+endsAt) ||
      endsAt <= startsAt ||
      endsAt <= new Date()
    )
      throw new BadRequestException('Invalid blackout window');
    await this.autonomy.getPolicy();
    return this.db.$transaction(async (tx) => {
      await this.autonomy.lock(tx);
      const window = await tx.publicationBlackout.upsert({
        where: { startsAt },
        create: { startsAt, endsAt },
        update: { endsAt },
      });
      await tx.auditLog.create({
        data: {
          actor: 'owner',
          action: 'office.blackout.configured',
          targetId: startsAt.toISOString(),
          details: {
            startsAt: startsAt.toISOString(),
            endsAt: endsAt.toISOString(),
          },
        },
      });
      return window;
    });
  }

  async dispatch(job: ScheduledJob) {
    if (!job.brandId) throw new BadRequestException('Brand required');
    const prior = await this.db.workflowPlan.findUnique({
      where: { requestId: job.id },
      select: { id: true },
    });
    if (prior) return 'Workflow ' + prior.id;
    const planned = parseSetupReserveTask(job.task);
    const reserve = await this.reports.reserve(job.brandId, new Date(), planned?.platform);
    const { settings } = reserve;
    if (!settings || settings.paused || !settings.dailyWorkflowBudget)
      throw new ConflictException(
        'Brand office workflow budget unavailable or paused',
      );
    const today =
      localTime(localDay(new Date()), '00:00') ??
      new Date(Date.now() - 86400000);
    const budgetUsed = await this.db.workflowPlan.count({
      where: {
        brandId: job.brandId,
        officeManaged: true,
        createdAt: { gte: today },
      },
    });
    const policy = await this.db.automationPolicy.findUnique({ where: { id: 'owner' } });
    const platformSchedule = planned && policy?.setupBrandId === job.brandId
      ? channelSchedules(policy, settings.channel).find((entry) => entry.platform === planned.platform)
      : undefined;
    if (planned && !platformSchedule?.times.includes(planned.time))
      return 'Channel schedule has changed';
    const channel = planned?.platform ?? (settings.channel === 'instagram' ? 'instagram' : 'telegram');
    const target = platformSchedule ? Math.max(3, platformSchedule.times.length) : settings.reserveTarget;
    const budget = policy?.setupBrandId === job.brandId
      ? setupWorkflowBudget(settings.dailyWorkflowBudget, setupSlotCount(policy), policy.researchIntervalHours)
      : settings.dailyWorkflowBudget;
    if (budgetUsed >= budget)
      return 'Daily workflow budget reached';

    if (job.kind === 'opportunities') {
      if (!(await this.db.researchSource.count({ where: { enabled: true } })))
        throw new BadRequestException('No enabled research sources');
      const workflow = await this.workflows.createMarket(
        job.id,
        'Scheduled opportunity discovery',
        job.brandId,
        { query: job.task === 'setup-discovery' ? undefined : job.task ?? undefined, limit: 3 },
        true,
      );
      return 'Workflow ' + workflow.id;
    }
    if (job.kind === 'creative') {
      const project = await this.db.studioProject.findFirst({
        where: { id: job.task ?? '', brandId: job.brandId, archived: false },
      });
      if (!project)
        throw new BadRequestException('Creative project is unavailable');
      const operation = project.kind === 'carousel' ? 'carousel' : 'storyboard';
      const workflow = await this.workflows.createStudio(
        job.id,
        'Scheduled creative preparation',
        project.id,
        operation,
        null,
        0,
        true,
      );
      return 'Workflow ' + workflow.id;
    }
    if (reserve.drafts.length >= target)
      return 'Reserve target met';
    const candidates = reserve.opportunities.map(({ id }) => id);
    const used = await this.db.contentDraft.findMany({
      where: { opportunityId: { in: candidates }, platform: channel },
      select: { opportunityId: true },
    });
    const open = await this.db.workflowPlan.findMany({
      where: {
        brandId: job.brandId,
        tasks: {
          some: {
            status: {
              in: [
                'QUEUED',
                'WAITING_DEPENDENCY',
                'RUNNING',
                'DEFERRED',
                'PAUSED',
                'WAITING_APPROVAL',
              ],
            },
          },
        },
      },
      select: { intelligence: true },
    });
    const pending = open.flatMap(({ intelligence }) =>
      intelligence &&
      typeof intelligence === 'object' &&
      !Array.isArray(intelligence) &&
      intelligence.kind === 'content-production' &&
      intelligence.channel === channel &&
      typeof intelligence.opportunityId === 'string'
        ? [intelligence.opportunityId]
        : [],
    );
    if (reserve.drafts.length + new Set(pending).size >= target)
      return 'Reserve preparation already queued';
    const next = candidates.find(
      (id) =>
        !pending.includes(id) &&
        !used.some((draft) => draft.opportunityId === id),
    );
    if (!next)
      throw new BadRequestException(
        'No fresh reviewed unused opportunity for this platform',
      );
    const workflow = await this.workflows.createProduction(
      job.id,
      'Scheduled reserve preparation',
      next,
      channel,
      settings.language === 'uz' ? 'uz' : 'en',
      true,
    );
    return 'Workflow ' + workflow.id;
  }

  proposeBrand(dto: BrandOnboardingDto, id?: string) {
    const fields = Object.fromEntries(
      dto.description.split(/\n|;\s*/).flatMap((line) => {
        const match = /^([^:]{2,35}):\s*(.+)$/.exec(line.trim());
        return match ? [[match[1].toLowerCase(), match[2]]] : [];
      }),
    );
    const proposal = {
      name: dto.name.trim(),
      language: dto.language,
      audience: fields.audience ?? fields.auditoriya ?? '',
      tone: fields.tone ?? fields.ohang ?? '',
      keywords: (fields.topics ?? fields.mavzular ?? '')
        .split(',')
        .map((item: string) => item.trim())
        .filter(Boolean),
      rules: dto.description.trim(),
    };
    return id
      ? this.db.brandOnboarding.upsert({
          where: { id },
          create: { id, proposal },
          update: {},
        })
      : this.db.brandOnboarding.create({ data: { proposal } });
  }

  async approveBrand(id: string) {
    return this.db.$transaction(async (tx) => {
      const [row] = await tx.$queryRaw<
        Array<{ brandId: string | null; proposal: unknown }>
      >`
        SELECT "brandId", proposal FROM "BrandOnboarding" WHERE id = ${id} FOR UPDATE
      `;
      if (!row) throw new NotFoundException('Brand proposal unavailable');
      if (row.brandId)
        return tx.brandProfile.findUniqueOrThrow({
          where: { id: row.brandId },
        });
      const proposal = row.proposal as {
        name: string;
        language: string;
        audience: string;
        tone: string;
        keywords: string[];
        rules: string;
      };
      if (!proposal.audience || !proposal.tone || !proposal.keywords.length)
        throw new BadRequestException(
          'Include Audience, Tone and Topics in the brand proposal',
        );
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(723012660)`;
      if (
        await tx.brandProfile.count({
          where: { name: { equals: proposal.name, mode: 'insensitive' } },
        })
      )
        throw new ConflictException('A brand with this name already exists');
      const brand = await tx.brandProfile.create({
        data: {
          ...proposal,
          office: { create: { language: proposal.language } },
        },
      });
      await tx.brandOnboarding.update({
        where: { id },
        data: { brandId: brand.id },
      });
      return brand;
    });
  }
}
