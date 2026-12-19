import { setupWorkflowBudget } from './office-schedule';
import {
  Injectable,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { DatabaseService } from '../database/database.service';
import { AutonomyService } from '../publishing/autonomy.service';
import { TelegramService } from '../publishing/telegram.service';
import { InstagramService } from '../publishing/instagram.service';
import { getConfiguredTarget } from '../publishing/integration-targets';
import { GptAccountsService } from '../providers/gpt-accounts.service';
import { GeminiService } from '../google-providers/gemini.service';
import { localDay, localTime, ownerTimezone } from '../atlas-command/owner-intent';
import { SetupDto, UpdateChannelSchedulesDto } from './setup.dto';
import { channelSchedules, preparationClock, setupReserveTask, type ChannelSchedule } from './channel-schedules';
import type { Prisma } from '../generated/prisma/client';
import { googleModelOrder } from '../model-router/task-models';

type Platform = 'telegram' | 'instagram';
type Check = { name: string; ok: boolean; detail: string };

@Injectable()
export class SetupService {
  constructor(
    private readonly db: DatabaseService,
    private readonly autonomy: AutonomyService,
    private readonly telegram: TelegramService,
    private readonly instagram: InstagramService,
    private readonly gpt: GptAccountsService,
    private readonly gemini: GeminiService,
  ) {}

  async status() {
    const [policy, brands] = await Promise.all([
      this.autonomy.getPolicy(),
      this.db.brandProfile.findMany({ orderBy: { name: 'asc' } }),
    ]);
    const office = policy.setupBrandId
      ? await this.db.brandOffice.findUnique({ where: { brandId: policy.setupBrandId } })
      : null;
    return {
      completed: policy.setupCompleted,
      paused: policy.officePaused,
      revision: policy.revision,
      brands,
      researchIntervalHours: policy.researchIntervalHours,
      publishTimes: policy.setupPublishTimes,
      schedules: channelSchedules(policy, office?.channel).map(({ platform, times }) => ({ platform, times })),
      channels: policy.setupChannels,
      autoRender: policy.setupAutoRender,
      dailyPostLimit: policy.dailyPostLimit,
      timezone: ownerTimezone(),
    };
  }

  private async checkGpt() {
    if (process.env.GPT_PLAN_USAGE_CONFIRMED !== 'true') return false;
    try {
      const status = await this.gpt.getStatus();
      if (status.status !== 'connected' || !status.sharing || !status.usageConfirmed) return false;
      const models = await this.gpt.listModels();
      return models.some((item) => process.env.GPT_MODEL
        ? item.slug === process.env.GPT_MODEL
        : /^gpt-[0-9]/.test(item.slug));
    } catch {
      return false;
    }
  }

  private async checkGemini() {
    try {
      if (!this.gemini.fundingVerified) return false;
      const models = await this.gemini.eligibleModels();
      return (
        googleModelOrder('chat', models).length > 0 &&
        googleModelOrder('writing', models).length > 0 &&
        googleModelOrder('analysis', models).length > 0 &&
        googleModelOrder('strategy', models).length > 0
      );
    } catch {
      return false;
    }
  }

  async check(dto: SetupDto) {
    const checks: Check[] = [];
    const policy = await this.autonomy.getPolicy();
    const targets: Partial<Record<Platform, string>> = {};
    const schedules = dto.schedules ?? [{ platform: dto.primaryChannel, times: dto.publishTimes }];
    const scheduleOk = schedules.every(({ platform }) => dto.channels.includes(platform)) &&
      schedules.some(({ times }) => times.length > 0) &&
      (!dto.schedules || dto.channels.every((platform) =>
        schedules.some((entry) => entry.platform === platform && entry.times.length > 0)));
    checks.push({ name: 'Kanal jadvallari', ok: scheduleOk, detail: 'Har bir tanlangan kanal uchun takroriy nashr vaqtlari.' });
    checks.push({
      name: 'Brand DNA',
      ok: dto.name.trim().length >= 3 && !!dto.audience.trim() && !!dto.tone.trim() &&
        dto.keywords.every((topic) => !!topic.trim()) && ['uz', 'en'].includes(dto.language),
      detail: 'Brend, auditoriya va mavzular.',
    });

    for (const channel of dto.channels) {
      let ok = false;
      let detail = 'Ulanishni tekshirib bo‘lmadi.';
      try {
        if (channel === 'telegram') {
          const status = await this.telegram.status();
          ok = status.connected && status.canPublish && status.publishingEnabled;
          if (status.connected && !status.canPublish) {
            detail = 'Botga kanalda post joylash huquqini bering.';
          } else if (status.connected && !status.publishingEnabled) {
            detail = 'Kanal ulangan. Telegram nashr ruxsati o‘chiq.';
          }
          if (ok) {
            targets.telegram = status.channelId;
            detail = status.channel;
          }
        } else {
          const status = await this.instagram.status();
          ok = status.connected && status.publishingEnabled && !!status.account?.id;
          if (status.connected && !status.publishingEnabled) {
            detail = 'Akkaunt ulangan. Instagram nashr ruxsati o‘chiq.';
          }
          if (ok && status.account) {
            targets.instagram = status.account.id;
            detail = '@' + status.account.username;
          }
        }
      } catch {
        // Provider credentials and raw errors are not exposed in setup checks.
      }
      checks.push({ name: channel, ok, detail });
    }

    const [gpt, gemini, sources] = await Promise.all([
      this.checkGpt(), this.checkGemini(),
      this.db.researchSource.count({ where: { enabled: true } }),
    ]);
    checks.push(
      {
        name: 'AI provider', ok: gpt || gemini,
        detail: [gpt ? 'ChatGPT: tayyor' : 'ChatGPT: tayyor emas', gemini ? 'Gemini: tayyor' : 'Gemini: chat, writing, analysis yoki strategy yo‘nalishi mavjud emas'].join(' · '),
      },
      { name: 'Research sources', ok: sources > 0, detail: `${sources} ta faol manba` },
      { name: 'Scheduler', ok: process.env.ENABLE_LOCAL_SCHEDULER === 'true', detail: 'Avtomatik vazifalar xizmati.' },
      { name: 'Asosiy kanal', ok: dto.channels.includes(dto.primaryChannel), detail: dto.primaryChannel },
      {
        name: 'Xavfsizlik', ok: !policy.emergencyStop && policy.officePaused,
        detail: policy.emergencyStop ? 'Emergency Stop faol.' : 'Ishga tushirishdan oldingi pauza.',
      },
      {
        name: 'Ish rejimi',
        ok: dto.mode === 'COPILOT' || process.env.ENABLE_AUTONOMOUS_PUBLISHING === 'true',
        detail: dto.mode === 'COPILOT' ? 'Kontent tayyorlash va qo‘lda nashr.' : process.env.ENABLE_AUTONOMOUS_PUBLISHING === 'true'
          ? 'Jadval asosida avtomatik nashr.'
          : 'Autonomous nashr ruxsati o‘chiq. Copilot rejimini tanlang yoki avtomatik nashrga ruxsat bering.',
      },
    );

    if (dto.ownerAlerts) {
      let connected = false;
      try {
        await this.telegram.verifyOwnerChat();
        connected = true;
      } catch {
        connected = false;
      }
      checks.push({
        name: 'Telegram bildirishnomalari',
        ok: connected,
        detail: connected ? 'Shaxsiy chat topildi.' : 'Botni va owner chat ID sozlamasini tekshiring.',
      });
    }

    const [pendingJobs, pendingTasks] = await Promise.all([
      this.db.scheduledJob.count({ where: { autoRun: true, status: { in: ['WAITING', 'READY'] } } }),
      this.db.workflowTask.count({ where: { status: { in: ['QUEUED', 'WAITING_DEPENDENCY', 'DEFERRED'] } } }),
    ]);
    checks.push({
      name: 'Mavjud vazifalar', ok: pendingJobs + pendingTasks === 0 || dto.resumeExisting,
      detail: `${pendingJobs} ta eski job, ${pendingTasks} ta kutilayotgan workflow task.`,
    });
    checks.push({
      name: 'Media preparation',
      ok:
        dto.mode === 'COPILOT' ||
        dto.autoRender ||
        (!schedules.some(({ platform, times }) => platform === 'instagram' && times.length) && dto.allowTextOnly),
      detail: dto.autoRender
        ? 'Lokal brendli grafiklar tanlangan.'
        : dto.primaryChannel === 'telegram' && dto.allowTextOnly
          ? 'Telegram uchun matnli postlarga ruxsat.'
          : 'Media avtomatik tayyorlanmaydi.',
    });
    return { ready: !policy.setupCompleted && checks.every((item) => item.ok), checks, targets, revision: policy.revision };
  }

  async start(dto: SetupDto) {
    const validation = await this.check(dto);
    if (!validation.ready) {
      return { completed: false as const, validation: { ready: false, checks: validation.checks, revision: validation.revision } };
    }
    return this.db.$transaction(async (tx) => {
      const policy = await this.autonomy.lock(tx);
      if (policy.setupCompleted) throw new ConflictException('Workspace allaqachon ishga tushirilgan.');
      if (policy.revision !== dto.expectedPolicyRevision || policy.emergencyStop || !policy.officePaused)
        throw new ConflictException('Sozlamalar o‘zgargan. Qayta tekshiring.');
      for (const channel of dto.channels) {
        if (await getConfiguredTarget(tx, channel) !== validation.targets[channel])
          throw new ConflictException('Kanal o‘zgargan. Qayta tekshiring.');
      }

      const brandData = {
        name: dto.name.trim(), audience: dto.audience.trim(), tone: dto.tone.trim(),
        language: dto.language, keywords: dto.keywords.map((topic) => topic.trim()), rules: dto.rules,
      };
      let brandId: string;
      if (dto.brandId) {
        const changed = await tx.brandProfile.updateMany({
          where: { id: dto.brandId, revision: dto.expectedBrandRevision },
          data: { ...brandData, revision: { increment: 1 } },
        });
        if (!dto.expectedBrandRevision || changed.count !== 1)
          throw new ConflictException('Brend o‘zgargan. Qayta yuklang.');
        brandId = dto.brandId;
      } else {
        brandId = (await tx.brandProfile.create({ data: brandData })).id;
      }

      const schedules = (dto.schedules ?? [{ platform: dto.primaryChannel, times: dto.publishTimes }])
        .map(({ platform, times }) => ({ platform, times: [...times].sort(), targetId: validation.targets[platform]! }));
      const times = schedules.flatMap((entry) => entry.times).sort();
      const officeSettings = {
        mode: dto.mode, paused: false, channel: dto.primaryChannel,
        language: dto.language, dailyPostLimit: times.length,
        reserveTarget: Math.max(3, times.length), dailyWorkflowBudget: setupWorkflowBudget(3, times.length, dto.researchIntervalHours),
      };
      await tx.brandOffice.upsert({
        where: { brandId }, create: { brandId, ...officeSettings },
        update: { ...officeSettings, revision: { increment: 1 } },
      });

      const now = new Date();
      await this.syncCalendar(tx, brandId, dto.language, schedules, now);
      await tx.scheduledJob.create({
        data: {
          kind: 'opportunities', brandId, autoRun: true, runAt: now,
          officeLanguage: dto.language, officeRepeatDays: 0, officeKey: `setup-first:${brandId}`,
        },
      });
      const saved = await tx.automationPolicy.update({
        where: { id: 'owner' },
        data: {
          setupCompleted: true, setupCompletedAt: now, setupBrandId: brandId,
          setupChannels: dto.channels, setupPublishTimes: dto.publishTimes,
          setupChannelSchedules: schedules,
          setupPrimaryTargetId: validation.targets[dto.primaryChannel],
          setupAllowTextOnly: dto.allowTextOnly,
          setupOwnerAlerts: dto.ownerAlerts,
          setupAutoRender: dto.autoRender,
          researchIntervalHours: dto.researchIntervalHours, nextResearchAt: now,
          mode: dto.mode, autoPublish: dto.mode === 'AUTONOMOUS', officePaused: false,
          dailyPostLimit: times.length, revision: { increment: 1 },
        },
      });
      await tx.auditLog.create({
        data: {
          actor: 'owner', action: 'workspace.setup.completed', targetId: brandId,
          details: { channels: dto.channels, schedules: schedules.map(({ platform, times }) => ({ platform, times })), mode: saved.mode, researchIntervalHours: saved.researchIntervalHours },
        },
      });
      return { completed: true, brandId, mode: saved.mode, autoPublish: saved.autoPublish };
    });
  }
  async updateSchedules(dto: UpdateChannelSchedulesDto) {
    await this.autonomy.getPolicy();
    await this.db.$transaction(async (tx) => {
      const policy = await this.autonomy.lock(tx);
      if (!policy.setupCompleted || !policy.setupBrandId)
        throw new ConflictException('Avval workspace sozlamalarini yakunlang.');
      if (policy.revision !== dto.expectedRevision)
        throw new ConflictException('Sozlamalar o‘zgargan. Qayta yuklang.');
      const brandId = policy.setupBrandId;
      const office = await tx.brandOffice.findUniqueOrThrow({ where: { brandId } });
      const existing = channelSchedules(policy, office.channel);
      const schedules: ChannelSchedule[] = [];
      for (const { platform, times } of dto.schedules) {
        if (!times.length) continue;
        const targetId = await getConfiguredTarget(tx, platform);
        if (!targetId) throw new BadRequestException('Kanal manzili sozlanmagan.');
        const previous = existing.find((entry) => entry.platform === platform);
        if (previous && previous.targetId !== targetId)
          throw new ConflictException('Kanal manzili o‘zgargan. Nashr integratsiyasini tekshiring.');
        schedules.push({ platform, times: [...times].sort(), targetId });
      }
      const now = new Date();
      await this.syncCalendar(tx, brandId, office.language, schedules, now);
      await tx.automationPolicy.update({
        where: { id: 'owner' },
        data: {
          setupChannelSchedules: schedules,
          setupChannels: [...new Set([...policy.setupChannels, ...schedules.map(({ platform }) => platform)])],
          revision: { increment: 1 },
        },
      });
      await tx.auditLog.create({
        data: {
          actor: 'owner', action: 'workspace.schedules.updated', targetId: brandId,
          details: { schedules: schedules.map(({ platform, times }) => ({ platform, times })) },
        },
      });
    });
    return this.status();
  }

  private async syncCalendar(
    tx: Prisma.TransactionClient,
    brandId: string,
    language: string,
    schedules: ChannelSchedule[],
    now: Date,
  ) {
    const timezone = ownerTimezone();
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(723012659)`;
    const entries = schedules.flatMap(({ platform, times }) =>
      times.map((time) => ({ clock: preparationClock(time, 60), task: setupReserveTask(platform, time) })));
    const earliest = schedules.flatMap(({ times }) => times).sort()[0];
    const planned: { kind: 'reserve' | 'opportunities'; clock: string; task: string }[] =
      entries.map((entry) => ({ kind: 'reserve', ...entry }));
    if (earliest) planned.push({ kind: 'opportunities', clock: preparationClock(earliest, 120), task: 'setup-discovery' });
    await tx.scheduledJob.updateMany({
      where: {
        brandId,
        OR: [
          { kind: 'reserve', task: { startsWith: 'setup-reserve:' }, NOT: { task: { in: entries.map(({ task }) => task) } } },
          { kind: 'opportunities', task: 'setup-discovery', ...(earliest ? { NOT: { officeClock: preparationClock(earliest, 120) } } : {}) },
        ],
        status: { in: ['WAITING', 'READY', 'DEFERRED'] },
      },
      data: { status: 'CANCELLED', completedAt: now },
    });
    const old = await tx.scheduledJob.findMany({
      where: { brandId, task: null, officeRepeatDays: 1, kind: { in: ['opportunities', 'reserve'] },
        status: { in: ['WAITING', 'READY', 'DEFERRED'] } },
    });
    const legacyIds = old.filter((job) => {
      const identity = createHash('sha256').update(JSON.stringify(['setup', brandId, job.kind, job.officeClock, job.repeatDailyTimezone])).digest('hex');
      return job.officeKey?.startsWith(identity + ':');
    }).map(({ id }) => id);
    await tx.scheduledJob.updateMany({
      where: { id: { in: legacyIds }, status: { in: ['WAITING', 'READY', 'DEFERRED'] } },
      data: { status: 'CANCELLED', completedAt: now },
    });
    for (const { kind, clock, task } of planned) {
      let runAt = localTime(localDay(now, 0, timezone), clock, timezone);
      if (!runAt || runAt <= now) runAt = localTime(localDay(now, 1, timezone), clock, timezone);
      if (!runAt) throw new BadRequestException('Jadval vaqtini aniqlab bo‘lmadi.');
      const existing = await tx.scheduledJob.findFirst({
        where: {
          brandId, kind, task: task ?? null, officeClock: clock, officeRepeatDays: 1, autoRun: true,
          status: { in: ['WAITING', 'READY', 'RUNNING', 'DEFERRED'] },
        },
      });
      if (existing) continue;
      const identity = createHash('sha256').update(JSON.stringify(['setup', brandId, kind, task ?? null, clock, timezone])).digest('hex');
      const officeKey = identity + ':' + runAt.toISOString();
      const revived = await tx.scheduledJob.updateMany({
        where: { officeKey, status: 'CANCELLED' },
        data: { status: 'WAITING', completedAt: null },
      });
      if (revived.count) continue;
      await tx.scheduledJob.upsert({
        where: { officeKey },
        update: {},
        create: { kind, task, brandId, runAt, autoRun: true, repeatDailyTimezone: timezone,
          officeRepeatDays: 1, officeClock: clock, officeLanguage: language, officeKey },
      });
    }
  }

}
