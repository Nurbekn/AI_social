import { Injectable, Optional } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { isUUID } from 'class-validator';
import { AtlasCommandService } from '../atlas-command/atlas-command.service';
import { localDay, localTime, ownerTimezone } from '../atlas-command/owner-intent';
import { channelSchedules, parseSetupReserveTask } from '../operations/channel-schedules';
import { ContentService } from '../content/content.service';
import { DraftImageService } from '../creative/draft-image.service';
import { buildTechTunezStyleSuffix, pickTechTunezStyle } from '../creative/visual-styles';
import { DatabaseService } from '../database/database.service';
import type { ModelPreference } from '../model-router/provider.types';
import { PublishingService } from '../publishing/publishing.service';

export interface AtlasToolDefinition {
  name: string;
  labelUz: string;
  description: string;
  params: string;
}

export interface AtlasToolOutcome {
  ok: boolean;
  summary: string;
  data?: unknown;
  execution?: Record<string, unknown>;
}

export const ATLAS_TOOL_DEFINITIONS: readonly AtlasToolDefinition[] = [
  {
    name: 'list_drafts',
    labelUz: 'Qoralamalar tekshirilmoqda...',
    description: 'List recent saved content drafts (newest first).',
    params: '{ "platform"?: "telegram" | "instagram", "limit"?: number (1-15) }',
  },
  {
    name: 'get_draft',
    labelUz: 'Qoralama ochilmoqda...',
    description: 'Read full text, revision, hold status, and metadata of a single draft.',
    params: '{ "draftId": "<uuid>" }',
  },
  {
    name: 'edit_draft',
    labelUz: 'Qoralama tahrirlanmoqda...',
    description: 'Update the text of a saved draft (requires current revision).',
    params: '{ "draftId": "<uuid>", "revision": number, "text": string }',
  },
  {
    name: 'prepare_draft',
    labelUz: 'Yangi post tayyorlanmoqda...',
    description: 'Queue a new Telegram draft preparation workflow for a topic.',
    params: '{ "topic": string }',
  },
  {
    name: 'list_schedules',
    labelUz: 'Jadvallar tekshirilmoqda...',
    description: 'List today channel publication slots (exact brand-local Asia/Tashkent times matching Rejada), background preparation jobs, and scheduled tasks.',
    params: '{ "scope"?: "today" | "all" }',
  },
  {
    name: 'schedule_post',
    labelUz: 'Post jadvalga qo‘shilmoqda...',
    description: 'Schedule post preparation at a specific local date and time (YYYY-MM-DD HH:MM).',
    params: '{ "date": "YYYY-MM-DD", "time": "HH:MM", "topic"?: string }',
  },
  {
    name: 'generate_image',
    labelUz: 'Rasm yaratilmoqda...',
    description: 'Generate an AI image via Cloudflare FLUX.1 [schnell] (with automatic local branded graphic fallback, zero paid fallback) and attach it as activeImageId on a saved draft. Returns the updated draft revision.',
    params: '{ "draftId": "<uuid>", "prompt"?: string }',
  },
  {
    name: 'publish_draft',
    labelUz: 'Telegramga joylanmoqda...',
    description: 'Publish a saved Telegram draft through backend guards (Emergency Stop, pause, target checks; owner publishes bypass dailyPostLimit). Set withImage: true when the owner asks "rasm bilan" / "rasm ham qo‘sh" and the draft lacks an image. Only call when the owner explicitly asks to publish.',
    params: '{ "draftId": "<uuid>", "revision": number, "withImage"?: boolean }',
  },
  {
    name: 'publishing_diagnostics',
    labelUz: 'Nashr diagnostikasi tekshirilmoqda...',
    description: 'Check exact auto-publishing blockers, env flags, policy/office flags, upcoming/same-day slots, and eligible ready draft counts per platform.',
    params: '{}',
  },
  {
    name: 'publication_history',
    labelUz: 'Nashr tarixi tekshirilmoqda...',
    description: 'List recent confirmed/attempted publications.',
    params: '{}',
  },
  {
    name: 'list_workflows',
    labelUz: 'Jarayonlar tekshirilmoqda...',
    description: 'List recent workflows or inspect a specific workflow by UUID.',
    params: '{ "workflowId"?: "<uuid>" }',
  },
  {
    name: 'list_agents',
    labelUz: 'Agentlar holati tekshirilmoqda...',
    description: 'List AI agents and their current statuses/activity.',
    params: '{}',
  },
  {
    name: 'system_status',
    labelUz: 'Tizim holati tekshirilmoqda...',
    description: 'Inspect live system status, automation policy, and active blockers.',
    params: '{}',
  },
  {
    name: 'providers_quota',
    labelUz: 'AI provider va kvotalar tekshirilmoqda...',
    description: 'Inspect configured AI providers (Gemini/GPT) and quota/readiness status.',
    params: '{}',
  },
  {
    name: 'list_inbox',
    labelUz: 'Xabarnomalar tekshirilmoqda...',
    description: 'Inspect Atlas inbox items, escalations, and issues needing owner review.',
    params: '{}',
  },
  {
    name: 'research_overview',
    labelUz: 'Tadqiqot va trendlar tekshirilmoqda...',
    description: 'Inspect recent market research trends, sources, or opportunities.',
    params: '{ "kind"?: "trends" | "sources" | "opportunities" }',
  },
  {
    name: 'studio_projects',
    labelUz: 'Creative Studio loyihalari tekshirilmoqda...',
    description: 'List Creative Studio carousel/video projects or inspect one by UUID.',
    params: '{ "projectId"?: "<uuid>" }',
  },
  {
    name: 'control_automation',
    labelUz: 'Avtomatlashtirish holati o‘zgartirilmoqda...',
    description: 'Pause/resume office work, trigger emergency stop, or request approval-gated mode/auto-publish changes. Only call on explicit owner instruction.',
    params: '{ "action": "pause" | "resume" | "emergency_stop" | "set_mode" | "set_auto_publish", "value"?: string | boolean }',
  },
] as const;

export function formatAtlasToolsForPrompt(): string {
  return ATLAS_TOOL_DEFINITIONS.map(
    (tool) => `- ${tool.name}: ${tool.description}\n  args: ${tool.params}`,
  ).join('\n');
}

export function getAtlasToolLabel(name: string): string {
  return (
    ATLAS_TOOL_DEFINITIONS.find((tool) => tool.name === name)?.labelUz ??
    'Ma’lumotlar tekshirilmoqda...'
  );
}

export function formatLocalClock(date: Date, timezone = ownerTimezone()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: timezone,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

export function serializeAtlasModelData(data: unknown): string {
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone: ownerTimezone(),
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZoneName: 'longOffset',
  });
  return JSON.stringify(data, function (this: Record<string, unknown>, key, value: unknown) {
    const original = this[key];
    const date = original instanceof Date
      ? original
      : typeof value === 'string' &&
          /(?:At|Until|Since)$/.test(key) &&
          /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
        ? new Date(value)
        : undefined;
    if (!date || !Number.isFinite(date.getTime())) return value;

    const { year, month, day, hour, minute, timeZoneName } = Object.fromEntries(
      formatter.formatToParts(date).map(({ type, value }) => [type, value]),
    );
    const offset = timeZoneName.slice(3) || '+00:00';
    return `${year}-${month}-${day} ${hour}:${minute} ${offset}`;
  });
}

@Injectable()
export class AtlasToolsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly actions: AtlasCommandService,
    private readonly content: ContentService,
    private readonly publishing: PublishingService,
    @Optional() private readonly images?: DraftImageService,
  ) {}

  private str(value: unknown): string | undefined {
    return typeof value === 'string' && value.trim() ? value.trim() : undefined;
  }

  private num(value: unknown): number | undefined {
    return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
  }

  private async runOwner(
    command: string,
    requestId: string,
    model: ModelPreference,
  ): Promise<AtlasToolOutcome> {
    const action = await this.actions.executeOwner(command, requestId, model);
    if (!action) {
      return { ok: false, summary: `Unsupported command: ${command}` };
    }
    const execution = JSON.parse(JSON.stringify(action)) as Record<string, unknown>;
    const ok = action.type !== 'BLOCKED' && action.type !== 'UNSUPPORTED';
    return {
      ok,
      summary: action.reply,
      data: 'data' in action ? action.data : execution,
      execution,
    };
  }

  async execute(
    tool: string,
    args: Record<string, unknown>,
    requestId: string,
    model: ModelPreference,
  ): Promise<AtlasToolOutcome> {
    try {
      switch (tool) {
        case 'list_drafts': {
          const platform = this.str(args.platform);
          const take = Math.min(Math.max(Math.trunc(this.num(args.limit) ?? 8), 1), 15);
          const drafts = await this.db.contentDraft.findMany({
            where:
              platform === 'telegram' || platform === 'instagram'
                ? { platform }
                : undefined,
            orderBy: { createdAt: 'desc' },
            take,
            select: {
              id: true,
              topic: true,
              platform: true,
              revision: true,
              copyRevision: true,
              automaticHold: true,
              publishingTextOnly: true,
              recommendedMedia: true,
              activeImageId: true,
              createdAt: true,
              text: true,
            },
          });
          const data = drafts.map((d) => ({
            id: d.id,
            topic: d.topic,
            platform: d.platform,
            revision: d.revision,
            copyRevision: d.copyRevision,
            automaticHold: d.automaticHold,
            hasMedia: Boolean(d.activeImageId),
            publishingTextOnly: d.publishingTextOnly,
            recommendedMedia: d.recommendedMedia,
            createdAt: d.createdAt.toISOString(),
            preview: d.text.slice(0, 180),
          }));
          return {
            ok: true,
            summary: `${data.length} ta qoralama topildi.`,
            data,
            execution: { type: 'RESULT', data },
          };
        }

        case 'get_draft': {
          const draftId = this.str(args.draftId);
          if (!draftId || !isUUID(draftId))
            return { ok: false, summary: 'Valid UUID draftId is required.' };
          const draft = await this.content.findOne(draftId);
          return {
            ok: true,
            summary: `Qoralama yuklandi: ${draft.topic}`,
            data: draft,
            execution: { type: 'RESULT', data: draft },
          };
        }

        case 'edit_draft': {
          const draftId = this.str(args.draftId);
          const revision = this.num(args.revision);
          const text = this.str(args.text);
          if (!draftId || !isUUID(draftId) || !revision || !text)
            return {
              ok: false,
              summary: 'draftId (UUID), revision (number), and text are required.',
            };
          const updated = await this.content.updateText(draftId, {
            text,
            expectedRevision: Math.trunc(revision),
          });
          return {
            ok: true,
            summary: `Qoralama yangilandi (v${updated.revision}).`,
            data: updated,
            execution: { type: 'RESULT', data: updated },
          };
        }

        case 'prepare_draft': {
          const topic = this.str(args.topic);
          if (!topic) return { ok: false, summary: 'topic is required.' };
          return this.runOwner(`telegram uchun post tayyorla: ${topic}`, requestId, model);
        }

        case 'list_schedules': {
          const scope = this.str(args.scope);
          const cmd =
            scope === 'today' ? 'bugungi vazifalarni ko‘rsat' : 'jadvallarni ko‘rsat';
          const base = await this.runOwner(cmd, requestId, model);
          if (!base.ok) return base;
          const timezone = ownerTimezone();
          const now = new Date();
          const today = localDay(now, 0, timezone);
          const tomorrow = localDay(now, 1, timezone);
          const dayAfter = localDay(now, 2, timezone);
          const start = localTime(today, '00:00', timezone);
          const end = localTime(scope === 'today' ? tomorrow : dayAfter, '00:00', timezone);
          const publicationSlots = await this.loadPublicationSlots(
            scope === 'today' ? [today] : [today, tomorrow],
            start,
            end,
            timezone,
            now,
          );
          const baseData = (base.data && typeof base.data === 'object' ? base.data : {}) as {
            jobs?: Array<Record<string, unknown>>;
            tasks?: Array<Record<string, unknown>>;
          };
          const annotatedJobs = Array.isArray(baseData.jobs)
            ? baseData.jobs.map((job) => {
                const taskName = typeof job.task === 'string' ? job.task : null;
                const parsed = parseSetupReserveTask(taskName);
                const runAtDate =
                  job.runAt instanceof Date
                    ? job.runAt
                    : typeof job.runAt === 'string'
                      ? new Date(job.runAt)
                      : null;
                const runAtLocal =
                  runAtDate && Number.isFinite(runAtDate.getTime())
                    ? formatLocalClock(runAtDate, timezone)
                    : undefined;
                return {
                  ...job,
                  ...(runAtLocal ? { runAtLocal } : {}),
                  ...(parsed
                    ? {
                        jobRole: 'draft-preparation-60m-before-publish',
                        preparesForPlatform: parsed.platform,
                        preparesForPublishTime: parsed.time,
                      }
                    : {}),
                };
              })
            : [];
          const enriched = {
            timezone,
            today,
            publicationSlots,
            jobs: annotatedJobs,
            tasks: Array.isArray(baseData.tasks) ? baseData.tasks : [],
          };
          const slotSummary = publicationSlots.length
            ? `Nashr slotlari (${timezone}): ${publicationSlots
                .map((slot) => `${slot.platform} ${slot.localTime} (${slot.status})`)
                .join(', ')}.`
            : base.summary;
          return {
            ok: true,
            summary: slotSummary,
            data: enriched,
            execution: { type: 'RESULT', data: enriched },
          };
        }

        case 'schedule_post': {
          const date = this.str(args.date);
          const time = this.str(args.time);
          const topic = this.str(args.topic);
          if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !time || !/^\d{2}:\d{2}$/.test(time))
            return {
              ok: false,
              summary: 'Valid date (YYYY-MM-DD) and time (HH:MM) are required.',
            };
          const cmd = topic
            ? `${date} ${time} post tayyorla: ${topic}`
            : `${date} ${time} post tayyorla`;
          return this.runOwner(cmd, requestId, model);
        }

        case 'generate_image': {
          const draftId = this.str(args.draftId);
          if (!draftId || !isUUID(draftId))
            return { ok: false, summary: 'Valid UUID draftId is required.' };
          if (!this.images)
            return { ok: false, summary: 'Rasm yaratish xizmati mavjud emas.' };
          const draft = await this.content.findOne(draftId);
          const styleSuffix = buildTechTunezStyleSuffix(
            pickTechTunezStyle({
              key: `techtunez:${draft.platform ?? 'general'}`,
              seed: `${draft.topic}:${requestId}`,
            }),
          );
          const customPrompt =
            this.str(args.prompt) ??
            `Editorial tech visual illustrating: ${draft.topic}. ${styleSuffix}`;
          const asset = await this.images.prepare(draftId, {
            requestId: `${requestId}:img:${randomUUID().slice(0, 8)}`,
            kind: 'GENERATED',
            expectedRevision: draft.revision,
            customPrompt,
          });
          const updatedDraftRevision = asset.appliedRevision ?? draft.revision;
          return {
            ok: asset.status === 'READY',
            summary:
              asset.status === 'READY'
                ? asset.detail ?? `Rasm qoralamaga biriktirildi (v${updatedDraftRevision}).`
                : asset.detail ?? `Rasm tayyorlanmadi (${asset.status}).`,
            data: { ...asset, updatedDraftRevision },
            execution: { type: 'IMAGE_ASSET', data: asset },
          };
        }

        case 'publish_draft': {
          const draftId = this.str(args.draftId);
          const revision = this.num(args.revision);
          if (!draftId || !isUUID(draftId) || !revision)
            return {
              ok: false,
              summary: 'Valid draftId (UUID) and current revision (number) are required.',
            };
          let targetRevision = Math.trunc(revision);
          if (args.withImage === true && this.images) {
            const draft = await this.db.contentDraft.findUnique({
              where: { id: draftId },
              select: { activeImageId: true, publishingTextOnly: true, topic: true, revision: true },
            });
            if (draft && !draft.activeImageId) {
              const asset = await this.images.prepare(draftId, {
                requestId: `${requestId}:pubimg:${randomUUID().slice(0, 8)}`,
                kind: 'GENERATED',
                expectedRevision: draft.revision,
                customPrompt: `Editorial tech visual illustrating: ${draft.topic}. ${buildTechTunezStyleSuffix(pickTechTunezStyle({ key: 'techtunez:telegram', seed: `${draft.topic}:${requestId}` }))}`,
              });
              if (asset.status !== 'READY') {
                return {
                  ok: false,
                  summary: asset.detail ?? `Rasm tayyorlanmadi (${asset.status}). Nashr to‘xtatildi.`,
                  data: asset,
                  execution: { type: 'IMAGE_ASSET', data: asset },
                };
              }
              if (asset.appliedRevision) targetRevision = asset.appliedRevision;
            } else if (draft?.publishingTextOnly) {
              const updated = await this.db.contentDraft.update({
                where: { id: draftId },
                data: { publishingTextOnly: false, revision: { increment: 1 } },
                select: { revision: true },
              });
              targetRevision = updated.revision;
            }
          }
          return this.runOwner(
            `telegramga joyla ${draftId} v${targetRevision}`,
            requestId,
            model,
          );
        }

        case 'publishing_diagnostics': {
          const diagnostics = await this.publishing.diagnostics();
          const summary =
            diagnostics.blockers.length === 0
              ? 'Avtomatik nashr tayyor (cheklov yo‘q).'
              : `${diagnostics.blockers.length} ta cheklov aniqlandi: ${diagnostics.blockers.slice(0, 3).join('; ')}`;
          return {
            ok: true,
            summary,
            data: diagnostics,
            execution: { type: 'RESULT', data: diagnostics },
          };
        }

        case 'publication_history':
          return this.runOwner('nashr tarixini ko‘rsat', requestId, model);

        case 'list_workflows': {
          const workflowId = this.str(args.workflowId);
          if (workflowId && isUUID(workflowId))
            return this.runOwner(`show workflow ${workflowId}`, requestId, model);
          return this.runOwner('list workflows', requestId, model);
        }

        case 'list_agents':
          return this.runOwner('agentlarim nima qilyapti', requestId, model);

        case 'system_status':
          return this.runOwner('tizim holatini ko‘rsat', requestId, model);

        case 'providers_quota':
          return this.runOwner('providerlarni ko‘rsat', requestId, model);

        case 'list_inbox':
          return this.runOwner('xabarnomalarni ko‘rsat', requestId, model);

        case 'research_overview': {
          const kind = this.str(args.kind);
          const cmd =
            kind === 'sources'
              ? 'list research sources'
              : kind === 'opportunities'
                ? 'list opportunities'
                : 'show trends';
          return this.runOwner(cmd, requestId, model);
        }

        case 'studio_projects': {
          const projectId = this.str(args.projectId);
          if (projectId && isUUID(projectId))
            return this.runOwner(`show creative project ${projectId}`, requestId, model);
          return this.runOwner('list studio projects', requestId, model);
        }

        case 'control_automation': {
          const action = this.str(args.action);
          if (action === 'pause')
            return this.runOwner('barcha avtomatik ishlarni vaqtincha to‘xtat', requestId, model);
          if (action === 'resume')
            return this.runOwner('avtomatik ishlarni tikla', requestId, model);
          if (action === 'emergency_stop')
            return this.runOwner('nashrni favqulodda to‘xtat', requestId, model);
          if (action === 'set_mode') {
            const val = this.str(args.value)?.toLowerCase();
            if (val === 'autonomous' || val === 'copilot')
              return this.runOwner(`set mode to ${val}`, requestId, model);
            return { ok: false, summary: 'value must be "autonomous" or "copilot".' };
          }
          if (action === 'set_auto_publish') {
            if (typeof args.value !== 'boolean')
              return { ok: false, summary: 'value must be boolean.' };
            return this.runOwner(
              args.value ? 'enable auto publish' : 'disable auto publish',
              requestId,
              model,
            );
          }
          return { ok: false, summary: 'Unknown control_automation action.' };
        }

        default:
          return { ok: false, summary: `Unknown tool: ${tool}` };
      }
    } catch (error) {
      const message = error instanceof Error && error.message ? error.message : String(error);
      return { ok: false, summary: message };
    }
  }

  private async loadPublicationSlots(
    days: string[],
    start: Date | undefined,
    end: Date | undefined,
    timezone: string,
    now: Date,
  ) {
    if (!start || !end || !this.db?.scheduledPublicationSlot?.findMany) return [];
    const [persisted, policy] = await Promise.all([
      this.db.scheduledPublicationSlot.findMany({
        where: { scheduledAt: { gte: start, lt: end } },
        orderBy: { scheduledAt: 'asc' },
        take: 100,
      }),
      this.db.automationPolicy?.findUnique
        ? this.db.automationPolicy.findUnique({ where: { id: 'owner' } })
        : Promise.resolve(null),
    ]);
    const office =
      policy?.setupBrandId && this.db.brandOffice?.findUnique
        ? await this.db.brandOffice.findUnique({ where: { brandId: policy.setupBrandId } })
        : null;
    const planned =
      policy?.setupCompleted &&
      policy.autoPublish &&
      policy.mode === 'AUTONOMOUS' &&
      office?.mode === 'AUTONOMOUS'
        ? channelSchedules(policy, office.channel).flatMap(({ platform, times }) =>
            days.flatMap((day) =>
              times.flatMap((clock) => {
                const at = localTime(day, clock, timezone);
                const id = `${office.brandId}:${platform}:${day}:${clock}`;
                if (!at || persisted.some((slot) => slot.id === id)) return [];
                const paused =
                  process.env.ENABLE_LOCAL_SCHEDULER !== 'true' ||
                  process.env.ENABLE_AUTONOMOUS_PUBLISHING !== 'true' ||
                  (platform === 'telegram'
                    ? process.env.ENABLE_TELEGRAM_PUBLISHING
                    : process.env.ENABLE_ZERNIO_PUBLISHING) !== 'true' ||
                  office.paused ||
                  policy.officePaused ||
                  policy.emergencyStop;
                const status = paused ? 'PAUSED' : at <= now ? 'DUE' : 'PLANNED';
                return [{ id, platform, scheduledAt: at, draftId: null, status }];
              }),
            ),
          )
        : [];
    const combined = [...persisted, ...planned]
      .filter((slot) => slot.platform === 'telegram' || slot.platform === 'instagram')
      .sort((a, b) => +new Date(a.scheduledAt) - +new Date(b.scheduledAt));
    return combined.map((slot) => {
      const at = slot.scheduledAt instanceof Date ? slot.scheduledAt : new Date(slot.scheduledAt);
      return {
        id: slot.id,
        platform: slot.platform,
        status: slot.status,
        scheduledAt: at,
        localDate: localDay(at, 0, timezone),
        localTime: formatLocalClock(at, timezone),
        draftId: slot.draftId ?? null,
      };
    });
  }
}
