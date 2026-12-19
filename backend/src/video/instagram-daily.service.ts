import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { localDay, localTime } from '../atlas-command/owner-intent';
import { CloudflareImageProvider } from '../creative/cloudflare-image.provider';
import { CreativeService } from '../creative/creative.service';
import { buildTechTunezStyleSuffix, pickTechTunezStyle } from '../creative/visual-styles';
import { extractBrandDna } from '../editorial/brand-dna';
import { DatabaseService } from '../database/database.service';
import type { Prisma } from '../generated/prisma/client';
import { InstagramService } from '../publishing/instagram.service';
import { TelegramService } from '../publishing/telegram.service';
import { FlowPromptsService, type DailyReelIdea } from './flow-prompts';
import { VideoService } from './video.service';

export type PrepStatus = 'PENDING' | 'READY' | 'FAILED';
export type DailyOutcome = 'PENDING' | 'REEL_PUBLISHED' | 'AUTO_POST_PUBLISHED' | 'SKIPPED';
export type FlowPromptPack = Awaited<ReturnType<FlowPromptsService['create']>>;

export interface InstagramAutoReelSettings {
  autoPublishPixabayReel: boolean;
  autoReelLanguage: 'en' | 'uz';
  autoReelEditMode: 'informative_en' | 'pro_edit' | 'voiceover';
  autoReelVoiceId?: string;
}

export interface DailyInstagramPlan {
  dayKey: string;
  prepStatus: PrepStatus;
  idea: DailyReelIdea | null;
  pack: FlowPromptPack | null;
  remindedAt: string | null;
  outcome: DailyOutcome;
  outcomeDetail?: string;
  externalId?: string;
  autoReelAttempts?: number;
  lastAutoReelAttemptAt?: string;
  updatedAt: string;
}

export interface DailyInstagramStatus extends DailyInstagramPlan {
  nextMilestone: '10:00' | '20:00' | null;
  timezone: string;
  settings: InstagramAutoReelSettings;
  pixabayConfigured: boolean;
}

const PLAN_TIMEZONE = 'Asia/Tashkent';
const PREP_CLOCK = '10:00';
const AUTO_REEL_CLOCK = '10:00';
const FALLBACK_CLOCK = '20:00';
const PLAN_KEY_PREFIX = 'instagram-daily-plan:';
const SETTINGS_KEY = 'instagram-daily-settings';
const OUTCOME_ALERT_PREFIX = 'instagram-daily-outcome:';
const STUDIO_URL = 'http://127.0.0.1:3000/#/studio';
const BOOT_DELAY_MS = 12_000;
const TICK_INTERVAL_MS = 5 * 60_000;
const PREP_RETRY_BACKOFF_MS = 15 * 60_000;
const AUTO_REEL_RETRY_COOLDOWN_MS = 15 * 60_000;
const AUTO_REEL_MAX_DAILY_ATTEMPTS = 3;

function planKey(dayKey: string) {
  return `${PLAN_KEY_PREFIX}${dayKey}`;
}

function emptyPlan(dayKey: string, now: Date): DailyInstagramPlan {
  return {
    dayKey,
    prepStatus: 'PENDING',
    idea: null,
    pack: null,
    remindedAt: null,
    outcome: 'PENDING',
    updatedAt: now.toISOString(),
  };
}

function hydratePlan(dayKey: string, evidence: unknown, now: Date): DailyInstagramPlan {
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) {
    return emptyPlan(dayKey, now);
  }
  const raw = evidence as Record<string, unknown>;
  const prepStatus: PrepStatus =
    raw.prepStatus === 'READY' || raw.prepStatus === 'FAILED' ? raw.prepStatus : 'PENDING';
  const outcome: DailyOutcome =
    raw.outcome === 'REEL_PUBLISHED' ||
    raw.outcome === 'AUTO_POST_PUBLISHED' ||
    raw.outcome === 'SKIPPED'
      ? raw.outcome
      : 'PENDING';
  return {
    dayKey,
    prepStatus,
    idea: raw.idea && typeof raw.idea === 'object' ? (raw.idea as DailyReelIdea) : null,
    pack: raw.pack && typeof raw.pack === 'object' ? (raw.pack as FlowPromptPack) : null,
    remindedAt: typeof raw.remindedAt === 'string' ? raw.remindedAt : null,
    outcome,
    ...(typeof raw.outcomeDetail === 'string' ? { outcomeDetail: raw.outcomeDetail } : {}),
    ...(typeof raw.externalId === 'string' ? { externalId: raw.externalId } : {}),
    ...(typeof raw.autoReelAttempts === 'number' && Number.isFinite(raw.autoReelAttempts)
      ? { autoReelAttempts: raw.autoReelAttempts }
      : {}),
    ...(typeof raw.lastAutoReelAttemptAt === 'string'
      ? { lastAutoReelAttemptAt: raw.lastAutoReelAttemptAt }
      : {}),
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : now.toISOString(),
  };
}

@Injectable()
export class InstagramDailyService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(InstagramDailyService.name);
  private readonly cloudflare: CloudflareImageProvider;
  private bootTimer?: NodeJS.Timeout;
  private intervalTimer?: NodeJS.Timeout;
  private busy = false;
  private nextPrepRetryAt = 0;

  constructor(
    private readonly db: DatabaseService,
    private readonly flow: FlowPromptsService,
    private readonly instagram: InstagramService,
    private readonly telegram: TelegramService,
    private readonly creative: CreativeService,
    @Optional() cloudflareProvider?: CloudflareImageProvider,
    @Optional() private readonly video?: VideoService,
  ) {
    this.cloudflare = cloudflareProvider ?? new CloudflareImageProvider();
  }

  onModuleInit() {
    this.bootTimer = setTimeout(() => {
      void this.tick();
      this.intervalTimer = setInterval(() => void this.tick(), TICK_INTERVAL_MS);
      this.intervalTimer.unref();
    }, BOOT_DELAY_MS);
    this.bootTimer.unref();
  }

  onModuleDestroy() {
    if (this.bootTimer) clearTimeout(this.bootTimer);
    if (this.intervalTimer) clearInterval(this.intervalTimer);
  }

  private async loadPlan(dayKey: string, now: Date): Promise<DailyInstagramPlan> {
    const existing = await this.db.officeInboxItem.findUnique({
      where: { dedupeKey: planKey(dayKey) },
      select: { evidence: true },
    });
    return hydratePlan(dayKey, existing?.evidence, now);
  }

  private async savePlan(plan: DailyInstagramPlan): Promise<void> {
    const dedupeKey = planKey(plan.dayKey);
    const title = `Instagram kunlik rejasi (${plan.dayKey})`;
    const message = [
      `Tayyorgarlik (10:00): ${plan.prepStatus}`,
      `Natija (20:00): ${plan.outcome}`,
      plan.idea?.title ? `Mavzu: ${plan.idea.title}` : undefined,
      plan.outcomeDetail ? `Izoh: ${plan.outcomeDetail}` : undefined,
    ]
      .filter(Boolean)
      .join('\n');
    const evidence = JSON.parse(JSON.stringify(plan)) as Prisma.InputJsonValue;
    await this.db.officeInboxItem.upsert({
      where: { dedupeKey },
      update: { title, message, evidence },
      create: {
        dedupeKey,
        kind: 'briefing',
        priority: 'low',
        title,
        message,
        origin: 'Instagram Daily',
        reference: dedupeKey,
        nextAction: 'Kontent studiyasida Instagram → Bugungi Reel bo‘limini oching.',
        evidence,
      },
    });
  }

  async getAutoReelSettings(): Promise<InstagramAutoReelSettings> {
    const defaults: InstagramAutoReelSettings = {
      autoPublishPixabayReel: true,
      autoReelLanguage: 'en',
      autoReelEditMode: 'informative_en',
    };
    try {
      const row = await this.db.officeInboxItem.findUnique({
        where: { dedupeKey: SETTINGS_KEY },
        select: { evidence: true },
      });
      const raw =
        row?.evidence && typeof row.evidence === 'object' && !Array.isArray(row.evidence)
          ? (row.evidence as Record<string, unknown>)
          : null;
      if (!raw) return defaults;
      return {
        autoPublishPixabayReel:
          typeof raw.autoPublishPixabayReel === 'boolean'
            ? raw.autoPublishPixabayReel
            : defaults.autoPublishPixabayReel,
        autoReelLanguage:
          raw.autoReelLanguage === 'uz' || raw.autoReelLanguage === 'en'
            ? raw.autoReelLanguage
            : defaults.autoReelLanguage,
        autoReelEditMode:
          raw.autoReelEditMode === 'informative_en' ||
          raw.autoReelEditMode === 'voiceover' ||
          raw.autoReelEditMode === 'pro_edit'
            ? raw.autoReelEditMode
            : defaults.autoReelEditMode,
        ...(typeof raw.autoReelVoiceId === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(raw.autoReelVoiceId.trim())
          ? { autoReelVoiceId: raw.autoReelVoiceId.trim() }
          : {}),
      };
    } catch {
      return defaults;
    }
  }

  async updateAutoReelSettings(
    patch: Partial<InstagramAutoReelSettings>,
  ): Promise<InstagramAutoReelSettings> {
    const current = await this.getAutoReelSettings();
    const next: InstagramAutoReelSettings = {
      autoPublishPixabayReel:
        typeof patch.autoPublishPixabayReel === 'boolean'
          ? patch.autoPublishPixabayReel
          : current.autoPublishPixabayReel,
      autoReelLanguage:
        patch.autoReelLanguage === 'uz' || patch.autoReelLanguage === 'en'
          ? patch.autoReelLanguage
          : current.autoReelLanguage,
      autoReelEditMode:
        patch.autoReelEditMode === 'informative_en' ||
        patch.autoReelEditMode === 'voiceover' ||
        patch.autoReelEditMode === 'pro_edit'
          ? patch.autoReelEditMode
          : current.autoReelEditMode,
      ...(patch.autoReelVoiceId !== undefined
        ? /^[a-zA-Z0-9_-]{1,80}$/.test(patch.autoReelVoiceId.trim())
          ? { autoReelVoiceId: patch.autoReelVoiceId.trim() }
          : {}
        : current.autoReelVoiceId
          ? { autoReelVoiceId: current.autoReelVoiceId }
          : {}),
    };
    const evidence = JSON.parse(JSON.stringify(next)) as Prisma.InputJsonValue;
    await this.db.officeInboxItem.upsert({
      where: { dedupeKey: SETTINGS_KEY },
      update: {
        title: 'Instagram Avto-Reel sozlamalari',
        message: `Pixabay Avto-Reel: ${next.autoPublishPixabayReel ? 'YOQILGAN' : 'O‘CHIRILGAN'} (${next.autoReelLanguage.toUpperCase()})`,
        evidence,
      },
      create: {
        dedupeKey: SETTINGS_KEY,
        kind: 'briefing',
        priority: 'low',
        title: 'Instagram Avto-Reel sozlamalari',
        message: `Pixabay Avto-Reel: ${next.autoPublishPixabayReel ? 'YOQILGAN' : 'O‘CHIRILGAN'} (${next.autoReelLanguage.toUpperCase()})`,
        origin: 'Instagram Daily',
        reference: SETTINGS_KEY,
        nextAction: 'Reels studiyasida Avto-Reel rejimini boshqaring.',
        evidence,
      },
    });
    return next;
  }

  async getStatus(now = new Date()): Promise<DailyInstagramStatus> {
    const dayKey = localDay(now, 0, PLAN_TIMEZONE);
    const [plan, settings] = await Promise.all([
      this.loadPlan(dayKey, now),
      this.getAutoReelSettings(),
    ]);
    const fallbackAt = localTime(dayKey, FALLBACK_CLOCK, PLAN_TIMEZONE);
    const nextMilestone: '10:00' | '20:00' | null =
      plan.outcome !== 'PENDING'
        ? null
        : settings.autoPublishPixabayReel
          ? '10:00'
          : plan.prepStatus !== 'READY' && (!fallbackAt || now < fallbackAt)
            ? '10:00'
            : '20:00';
    return {
      ...plan,
      nextMilestone,
      timezone: PLAN_TIMEZONE,
      settings,
      pixabayConfigured: Boolean(process.env.PIXABAY_API_KEY?.trim()),
    };
  }

  async markReelPublished(now = new Date(), externalId?: string): Promise<void> {
    const dayKey = localDay(now, 0, PLAN_TIMEZONE);
    try {
      const plan = await this.loadPlan(dayKey, now);
      if (plan.outcome === 'REEL_PUBLISHED') return;
      plan.outcome = 'REEL_PUBLISHED';
      if (externalId) plan.externalId = externalId;
      plan.updatedAt = now.toISOString();
      await this.savePlan(plan);
    } catch (error) {
      this.logger.warn(
        `Failed to mark Instagram Reel published for ${dayKey}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private async sendDedupedOwnerDm(alertKey: string, text: string): Promise<boolean> {
    const claimed = await this.db.ownerAlertDelivery.createMany({
      data: [{ id: alertKey }],
      skipDuplicates: true,
    });
    if (!claimed.count) return false;
    let status = 'UNKNOWN';
    try {
      await this.telegram.sendOwnerAlert(text);
      status = 'SENT';
      return true;
    } catch (error) {
      status = 'REVIEW_REQUIRED';
      this.logger.warn(
        `Failed sending Telegram owner DM (${alertKey}): ${error instanceof Error ? error.message : String(error)}`,
      );
      return false;
    } finally {
      await this.db.ownerAlertDelivery
        .update({ where: { id: alertKey }, data: { status } })
        .catch(() => undefined);
    }
  }

  private async resolveActiveBrandDna() {
    try {
      const policy = this.db.automationPolicy?.findUnique
        ? await this.db.automationPolicy.findUnique({
            where: { id: 'owner' },
            select: { setupBrandId: true },
          })
        : null;
      const brand = policy?.setupBrandId && this.db.brandProfile?.findUnique
        ? await this.db.brandProfile.findUnique({ where: { id: policy.setupBrandId } })
        : this.db.brandProfile?.findFirst
          ? await this.db.brandProfile.findFirst({ orderBy: { createdAt: 'asc' } })
          : null;
      return extractBrandDna(brand);
    } catch {
      return extractBrandDna(null);
    }
  }

  private async runMorningPrep(plan: DailyInstagramPlan, now: Date): Promise<void> {
    try {
      const dna = await this.resolveActiveBrandDna();
      const idea = plan.idea ?? (await this.flow.dailyIdea());
      const pack =
        plan.pack ??
        (await this.flow.create({
          topic: idea.angle || idea.dailyConcept,
          durationSec: idea.recommendedDurationSec,
          aspectRatio: '9:16',
          brand: dna.name,
          hookStyle: idea.recommendedHookStyle,
          hook: idea.coldOpenHook,
          ...(idea.format ? { format: idea.format } : {}),
        }));
      plan.idea = idea;
      plan.pack = pack;
      plan.prepStatus = 'READY';
      plan.updatedAt = now.toISOString();
      await this.savePlan(plan);
      this.nextPrepRetryAt = 0;
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Instagram 10:00 prep failed for ${plan.dayKey}: ${detail}`);
      plan.prepStatus = 'FAILED';
      plan.outcomeDetail = detail.slice(0, 200);
      plan.updatedAt = now.toISOString();
      this.nextPrepRetryAt = +now + PREP_RETRY_BACKOFF_MS;
      await this.savePlan(plan).catch(() => undefined);
    }
  }

  private async hasInstagramPublicationToday(dayKey: string, now: Date) {
    const dayStart = localTime(dayKey, '00:00', PLAN_TIMEZONE) ?? new Date(+now - 86_400_000);
    return this.db.publication.findFirst({
      where: {
        platform: 'instagram',
        status: { in: ['PUBLISHED', 'PUBLISHING'] },
        OR: [{ publishedAt: { gte: dayStart } }, { createdAt: { gte: dayStart } }],
      },
      select: { id: true, externalId: true },
    });
  }

  private async generateFallbackImage(dayKey: string, idea: DailyReelIdea): Promise<Buffer> {
    const dna = await this.resolveActiveBrandDna();
    const isTech = /techtunez|tech|ai|dastur|software/i.test(`${dna.name} ${dna.niche}`);
    const styleSuffix = isTech
      ? buildTechTunezStyleSuffix(pickTechTunezStyle({ key: `${dna.name}:instagram`, seed: `${dayKey}:${idea.title}` }))
      : `${dna.visualStyle}. Zero text, letters, logos, or watermarks inside the image.`;
    const prompt = `${idea.title}. ${idea.angle}. ${styleSuffix}`.slice(0, 880);
    try {
      const entitlement = await this.cloudflare.entitlement();
      if (entitlement.verified) {
        return await this.cloudflare.generate({
          prompt,
          width: 1080,
          height: 1350,
          requestId: `ig-daily-${dayKey}`,
          signal: AbortSignal.timeout(75_000),
        });
      }
    } catch (error) {
      this.logger.warn(
        `Cloudflare FLUX.1 fallback image failed for ${dayKey}, using local graphic: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    return this.creative.render({
      title: idea.title,
      subtitle: idea.coldOpenHook,
      brand: dna.name,
      theme: isTech ? 'technology' : 'creative',
      format: 'portrait',
    });
  }

  private async runDailyAutoReel(
    plan: DailyInstagramPlan,
    settings: InstagramAutoReelSettings,
    now: Date,
  ): Promise<void> {
    const existingPub = await this.hasInstagramPublicationToday(plan.dayKey, now);
    if (existingPub) {
      plan.outcome = 'REEL_PUBLISHED';
      if (existingPub.externalId) plan.externalId = existingPub.externalId;
      plan.updatedAt = now.toISOString();
      await this.savePlan(plan);
      return;
    }

    if (process.env.ENABLE_ZERNIO_PUBLISHING !== 'true') {
      plan.outcome = 'SKIPPED';
      plan.outcomeDetail = 'ENABLE_ZERNIO_PUBLISHING yoqilmagan.';
      plan.updatedAt = now.toISOString();
      await this.savePlan(plan);
      await this.sendDedupedOwnerDm(
        `${OUTCOME_ALERT_PREFIX}${plan.dayKey}`,
        `⚠️ 10:00 Instagram Avto-Reel o‘tkazib yuborildi: ENABLE_ZERNIO_PUBLISHING yoqilmagan.\n👉 ${STUDIO_URL}`,
      );
      return;
    }

    if (!process.env.PIXABAY_API_KEY?.trim() || !this.video) return;

    const attempts = plan.autoReelAttempts ?? 0;
    if (attempts >= AUTO_REEL_MAX_DAILY_ATTEMPTS) return;
    if (plan.lastAutoReelAttemptAt) {
      const elapsed = +now - +new Date(plan.lastAutoReelAttemptAt);
      if (Number.isFinite(elapsed) && elapsed >= 0 && elapsed < AUTO_REEL_RETRY_COOLDOWN_MS) {
        return;
      }
    }

    plan.autoReelAttempts = attempts + 1;
    plan.lastAutoReelAttemptAt = now.toISOString();
    plan.updatedAt = now.toISOString();
    await this.savePlan(plan).catch(() => undefined);

    try {
      const autoReel = await this.video.autoAssembleFromPixabay({
        language: settings.autoReelLanguage,
        editMode: settings.autoReelEditMode,
        voiceId: settings.autoReelVoiceId,
        topic: plan.idea?.angle || plan.idea?.dailyConcept,
      });
      const published = await this.video.publishReel({
        filename: autoReel.filename,
        caption: autoReel.caption,
      });
      plan.outcome = 'REEL_PUBLISHED';
      if (published.externalId) plan.externalId = published.externalId;
      plan.outcomeDetail = `10:00 Avto-Reel (${settings.autoReelEditMode}) joylandi`;
      plan.updatedAt = now.toISOString();
      await this.savePlan(plan);

      await this.sendDedupedOwnerDm(
        `${OUTCOME_ALERT_PREFIX}${plan.dayKey}`,
        [
          '✅ <b>Bugungi Instagram Reel joylandi!</b>',
          '',
          autoReel.pack.coldOpenHook ? `<b>Hook:</b> “${autoReel.pack.coldOpenHook}”` : '',
          published.permalink
            ? `🔗 ${published.permalink}`
            : published.externalId
              ? `ID: ${published.externalId}`
              : '',
          `👉 ${STUDIO_URL}`,
        ]
          .filter(Boolean)
          .join('\n'),
      );
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.warn(
        `10:00 Instagram Auto-Reel attempt ${plan.autoReelAttempts}/${AUTO_REEL_MAX_DAILY_ATTEMPTS} failed for ${plan.dayKey}: ${detail}`,
      );
      plan.outcomeDetail = `Urinish ${plan.autoReelAttempts}/${AUTO_REEL_MAX_DAILY_ATTEMPTS}: ${detail.slice(0, 160)}`;
      plan.updatedAt = now.toISOString();
      await this.savePlan(plan).catch(() => undefined);
      if (plan.autoReelAttempts >= AUTO_REEL_MAX_DAILY_ATTEMPTS) {
        await this.sendDedupedOwnerDm(
          `${OUTCOME_ALERT_PREFIX}${plan.dayKey}`,
          `⚠️ <b>Xatolik:</b> Bugungi Instagram Avto-Reel joylanmadi (${detail.slice(0, 140)}).\n👉 ${STUDIO_URL}`,
        );
      }
    }
  }

  private async runEveningFallback(plan: DailyInstagramPlan, now: Date): Promise<void> {
    const existingPub = await this.hasInstagramPublicationToday(plan.dayKey, now);
    if (existingPub) {
      plan.outcome = 'REEL_PUBLISHED';
      if (existingPub.externalId) plan.externalId = existingPub.externalId;
      plan.updatedAt = now.toISOString();
      await this.savePlan(plan);
      return;
    }

    if (process.env.ENABLE_ZERNIO_PUBLISHING !== 'true') {
      plan.outcome = 'SKIPPED';
      plan.outcomeDetail = 'ENABLE_ZERNIO_PUBLISHING yoqilmagan.';
      plan.updatedAt = now.toISOString();
      await this.savePlan(plan);
      await this.sendDedupedOwnerDm(
        `${OUTCOME_ALERT_PREFIX}${plan.dayKey}`,
        `⚠️ 20:00 Instagram avto-posti o‘tkazib yuborildi: ENABLE_ZERNIO_PUBLISHING yoqilmagan.\n👉 ${STUDIO_URL}`,
      );
      return;
    }

    // 1. Pixabay Auto-Reel (default ON when PIXABAY_API_KEY is set): assemble 3-clip edited Reel + auto-cover and publish via Zernio.
    const settings = await this.getAutoReelSettings();
    if (
      settings.autoPublishPixabayReel &&
      process.env.PIXABAY_API_KEY?.trim() &&
      this.video
    ) {
      try {
        const autoReel = await this.video.autoAssembleFromPixabay({
          language: settings.autoReelLanguage,
          editMode: settings.autoReelEditMode,
          voiceId: settings.autoReelVoiceId,
          topic: plan.idea?.angle || plan.idea?.dailyConcept,
        });
        const published = await this.video.publishReel({
          filename: autoReel.filename,
          caption: autoReel.caption,
        });
        plan.outcome = 'REEL_PUBLISHED';
        if (published.externalId) plan.externalId = published.externalId;
        plan.outcomeDetail = `Pixabay Avto-Reel (${settings.autoReelLanguage.toUpperCase()}) joylandi`;
        plan.updatedAt = now.toISOString();
        await this.savePlan(plan);

        await this.sendDedupedOwnerDm(
          `${OUTCOME_ALERT_PREFIX}${plan.dayKey}`,
          [
            '🎬 <b>Pixabay Avto-Reel Instagramga joylandi!</b>',
            '',
            autoReel.pack.coldOpenHook ? `<b>Hook:</b> “${autoReel.pack.coldOpenHook}”` : '',
            published.permalink
              ? `🔗 ${published.permalink}`
              : published.externalId
                ? `ID: ${published.externalId}`
                : '',
            `👉 ${STUDIO_URL}`,
          ]
            .filter(Boolean)
            .join('\n'),
        );
        return;
      } catch (error) {
        this.logger.warn(
          `Pixabay Auto-Reel failed for ${plan.dayKey}, falling back to static image post: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    try {
      const dna = await this.resolveActiveBrandDna();
      const idea = plan.idea ?? (await this.flow.dailyIdea());
      plan.idea = idea;
      const body =
        plan.pack?.fullVoiceoverUz?.trim() ||
        [idea.coldOpenHook, idea.angle, idea.whyTrending].filter(Boolean).join('\n\n');
      const tags = dna.defaultHashtags.length ? dna.defaultHashtags.slice(0, 5).join(' ') : '#reels';
      const caption = `${idea.title}\n\n${body}\n\n${tags}`.slice(0, 2200);

      const rawImage = await this.generateFallbackImage(plan.dayKey, idea);
      const jpeg = await this.instagram.jpeg(rawImage);
      const target = await this.instagram.getTarget();
      const attemptId = `ig-daily-${plan.dayKey}`;
      const slug = dna.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'post';
      const mediaUrl = await this.instagram.uploadMedia(
        new Blob([new Uint8Array(jpeg)], { type: 'image/jpeg' }),
        `${slug}-${plan.dayKey}.jpg`,
        (send) => send(),
      );
      const delivery = await this.instagram.publishMedia(
        target,
        caption,
        [{ url: mediaUrl, type: 'image' }],
        attemptId,
      );

      if (delivery.status === 'FAILED') {
        plan.outcome = 'SKIPPED';
        plan.outcomeDetail = delivery.reason;
        plan.updatedAt = now.toISOString();
        await this.savePlan(plan);
        await this.sendDedupedOwnerDm(
          `${OUTCOME_ALERT_PREFIX}${plan.dayKey}`,
          `❌ 20:00 Instagram avto-posti joylanmadi: ${delivery.reason}\n👉 ${STUDIO_URL}`,
        );
        return;
      }

      plan.outcome = 'AUTO_POST_PUBLISHED';
      if (delivery.externalId) plan.externalId = delivery.externalId;
      if (delivery.status === 'UNCERTAIN') plan.outcomeDetail = delivery.reason;
      plan.updatedAt = now.toISOString();
      await this.savePlan(plan);

      const preview = caption.slice(0, 260);
      await this.sendDedupedOwnerDm(
        `${OUTCOME_ALERT_PREFIX}${plan.dayKey}`,
        [
          '✅ <b>Instagram avto-posti joylandi!</b>',
          '',
          'Bugun Reel yuklanmagani uchun 20:00 da dark-neon rasmli post chiqarildi.',
          '',
          preview,
          delivery.externalId ? `\nID: ${delivery.externalId}` : '',
          `👉 ${STUDIO_URL}`,
        ]
          .filter(Boolean)
          .join('\n'),
      );
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Instagram 20:00 fallback failed for ${plan.dayKey}: ${detail}`);
      plan.outcome = 'SKIPPED';
      plan.outcomeDetail = detail.slice(0, 200);
      plan.updatedAt = now.toISOString();
      await this.savePlan(plan).catch(() => undefined);
      await this.sendDedupedOwnerDm(
        `${OUTCOME_ALERT_PREFIX}${plan.dayKey}`,
        `❌ 20:00 Instagram avto-posti xatolik bilan to‘xtadi: ${detail.slice(0, 180)}\n👉 ${STUDIO_URL}`,
      );
    }
  }

  async tick(now = new Date()): Promise<void> {
    if (this.busy) return;
    if (process.env.ENABLE_LOCAL_SCHEDULER !== 'true') return;
    this.busy = true;
    try {
      const policy = await this.db.automationPolicy.findUnique({
        where: { id: 'owner' },
        select: { emergencyStop: true, officePaused: true },
      });
      if (policy?.emergencyStop || policy?.officePaused) return;

      const dayKey = localDay(now, 0, PLAN_TIMEZONE);
      const [plan, settings] = await Promise.all([
        this.loadPlan(dayKey, now),
        this.getAutoReelSettings(),
      ]);

      const autoReelAt = localTime(dayKey, AUTO_REEL_CLOCK, PLAN_TIMEZONE);
      if (
        settings.autoPublishPixabayReel &&
        autoReelAt &&
        now >= autoReelAt &&
        plan.outcome === 'PENDING' &&
        process.env.PIXABAY_API_KEY?.trim() &&
        this.video
      ) {
        await this.runDailyAutoReel(plan, settings, now);
        if (plan.outcome !== 'PENDING') return;
      }

      const prepAt = localTime(dayKey, PREP_CLOCK, PLAN_TIMEZONE);
      if (prepAt && now >= prepAt && plan.prepStatus !== 'READY' && this.nextPrepRetryAt <= +now) {
        await this.runMorningPrep(plan, now);
      }

      const fallbackAt = localTime(dayKey, FALLBACK_CLOCK, PLAN_TIMEZONE);
      if (fallbackAt && now >= fallbackAt && plan.outcome === 'PENDING') {
        await this.runEveningFallback(plan, now);
      }
    } catch (error) {
      this.logger.warn(
        `Instagram daily scheduler tick failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    } finally {
      this.busy = false;
    }
  }
}
