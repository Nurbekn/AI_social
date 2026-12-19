import { channelSchedules } from '../operations/channel-schedules';
import { createHash, randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { localDay } from '../atlas-command/owner-intent';
import type {
  ContentDraft,
  DraftImageAsset,
  Prisma,
  VisualBriefRevision,
} from '../generated/prisma/client';
import { PublicFetchService } from '../research/public-fetch.service';
import { CreativeService } from './creative.service';
import { ImageGenerationService } from './image-generation.service';
import {
  extractSearchSubject,
  RealMediaService,
  stripHtmlTags,
} from './real-media.service';
import {
  imageDimensions,
  normalizeImage,
  type WatermarkPosition,
} from './image-normalization';
import type { VisualBrief, VisualSource } from './visual-brief';
import {
  buildTechTunezStyleSuffix,
  detectStyleId,
  normalizeBrandCasing,
  pickTechTunezStyle,
  TECHTUNEZ_IMAGE_GUARDRAILS,
} from './visual-styles';

export { normalizeBrandCasing, TECHTUNEZ_VISUAL_STYLE } from './visual-styles';

type ImageKind = 'GENERATED' | 'UPLOAD' | 'SOURCE' | 'RENDERED';
export interface PrepareImage {
  requestId: string;
  kind: ImageKind;
  expectedRevision?: number;
  watermark?: string;
  watermarkPosition?: WatermarkPosition;
  sourceUrl?: string;
  rightsConfirmed?: boolean;
  customPrompt?: string;
  disableLocalFallback?: boolean;
}

type AutomaticImageScope = {
  brandId: string;
  policyRevision: number;
};

type AssetRecord = Omit<DraftImageAsset, 'bytes' | 'requestFingerprint'>;
const metadata = { bytes: true, requestFingerprint: true } as const;
const interruptionMs = 5 * 60_000;

function fitFluxPrompt(core: string, style: string, maxChars = 880): string {
  const trimmedCore = stripHtmlTags(core).trim();
  if (!style || detectStyleId(trimmedCore)) return trimmedCore.slice(0, maxChars);
  const separator = '\n';
  const maxCore = Math.max(120, maxChars - style.length - separator.length);
  const keptCore = trimmedCore.length <= maxCore ? trimmedCore : trimmedCore.slice(0, maxCore).trimEnd();
  return `${keptCore}${separator}${style}`.slice(0, maxChars);
}

export function buildPhotorealisticFallbackPrompt(
  topic: string,
  text?: string | null,
  brandNiche?: string | null,
): string {
  const combined = [topic, text ?? ''].filter(Boolean).join('\n');
  const subject = extractSearchSubject(combined);
  const cleanTopic = stripHtmlTags(topic).replace(/\s+/g, ' ').trim();
  const focus = subject || cleanTopic || 'modern engineering desk';
  const nicheHint = brandNiche?.trim() ? ` (${stripHtmlTags(brandNiche).trim()})` : '';
  return `Authentic 35mm f/1.8 documentary photojournalism photograph in Reuters / The Verge / Bloomberg editorial style depicting one concrete physical scene for ${focus}${nicheHint}. Natural ambient lighting, shallow depth of field, subtle film grain, true-to-life colors. Strictly no neon glow, no cyberpunk, no holograms, no floating icons, no 3D CGI look, no text, no letters, no logos, no multi-person crowd faces.`;
}

export function graphicSubtitle(body: string, title: string) {
  const cleanBody = stripHtmlTags(body);
  const cleanTitle = stripHtmlTags(title);
  const firstParagraph = cleanBody.trim().split(/\r?\n\s*\r?\n/u)[0] ?? '';
  const copy = firstParagraph
    .replace(/!?\[([^\]]*)\]\([^)]*\)/gu, '$1')
    .replace(/https?:\/\/\S+/gu, '')
    .replace(/^[\s#>*_-]+/gmu, '')
    .replace(/[*_`~]/gu, '')
    .replace(/\s+/gu, ' ')
    .trim();
  const sentences = new Intl.Segmenter('uz', { granularity: 'sentence' });
  const headline = cleanTitle.trim().replace(/\s+/gu, ' ').toLowerCase().replace(/[.!?]+$/u, '');
  for (const { segment } of sentences.segment(copy)) {
    const sentence = segment.trim();
    if (sentence.toLowerCase().replace(/[.!?]+$/u, '') !== headline) return sentence;
  }
  return '';
}

function receipt(asset: AssetRecord) {
  return asset.status === 'RUNNING' &&
    Date.now() - +asset.createdAt >= interruptionMs
    ? {
        ...asset,
        status: 'INTERRUPTED',
        detail: 'No result was recorded. Start a new request to try again.',
      }
    : asset;
}

@Injectable()
export class DraftImageService {
  constructor(
    private readonly db: DatabaseService,
    private readonly renderer: CreativeService,
    private readonly sources: PublicFetchService,
    private readonly generation: ImageGenerationService,
    @Optional() private readonly realMedia?: RealMediaService,
  ) {}

  /**
   * Strict Real-Media-First strategy:
   * Real Video -> Real Photo (Article / Wikipedia / Wikimedia / Openverse / Pexels) -> Cloudflare FLUX.1 photorealistic fallback.
   * Never falls back to the local gray SVG text card.
   */
  async prepareRealFirst(draftId: string) {
    const draft = await this.db.contentDraft.findUnique({
      where: { id: draftId },
      select: { id: true, topic: true, text: true, sourceUrls: true, revision: true },
    });
    if (!draft) throw new NotFoundException('Draft not found');

    if (this.realMedia) {
      const searchQuery = [draft.topic, draft.text].filter(Boolean).join('\n');
      const candidates = await this.realMedia.searchRealMedia({
        query: searchQuery,
        sourceUrls: draft.sourceUrls ?? [],
        mediaType: 'all',
      });
      for (const candidate of candidates) {
        try {
          const asset = await this.realMedia.attachRealMedia(draft.id, {
            url: candidate.url,
            mediaType: candidate.mediaType,
            sourceLabel: candidate.sourceBadge,
          });
          return {
            strategy: 'real_first' as const,
            usedFallbackAi: false,
            sourceBadge: candidate.sourceBadge,
            mediaType: candidate.mediaType,
            asset,
          };
        } catch {
          /* try next real media candidate before falling back to AI FLUX.1 */
        }
      }
    }

    const fallbackPrompt = buildPhotorealisticFallbackPrompt(draft.topic, draft.text);
    const fallbackAsset = await this.prepare(draft.id, {
      requestId: `real-first-ai-fallback:${randomUUID()}`,
      kind: 'GENERATED',
      expectedRevision: draft.revision,
      customPrompt: fallbackPrompt,
      disableLocalFallback: true,
    });
    return {
      strategy: 'real_first' as const,
      usedFallbackAi: true,
      sourceBadge: 'AI FLUX.1',
      mediaType: 'photo' as const,
      asset: fallbackAsset,
    };
  }

  async inspect(draftId: string) {
    const draft = await this.db.contentDraft.findUnique({
      where: { id: draftId },
      select: {
        revision: true,
        activeImageId: true,
        format: true,
        platform: true,
      },
    });
    if (!draft) throw new NotFoundException('Draft not found');
    const [assets, provider, policy] = await Promise.all([
      this.db.draftImageAsset.findMany({
        where: { draftId },
        omit: metadata,
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      this.generation.eligible(),
      this.db.automationPolicy.findUnique({
        where: { id: 'owner' },
        select: { emergencyStop: true },
      }),
    ]);
    return {
      draftId,
      revision: draft.revision,
      activeImageId: draft.activeImageId,
      assets: assets.map(receipt),
      width: imageDimensions(draft.platform, draft.format).width,
      height: imageDimensions(draft.platform, draft.format).height,
      generationAvailable: !!provider && !policy?.emergencyStop,
      generationBlocker: policy?.emergencyStop
        ? 'Emergency stop is active.'
        : provider
          ? null
          : 'No verified image provider without paid overage is available.',
    };
  }

  async getImage(draftId: string, id: string) {
    const row = await this.db.draftImageAsset.findFirst({
      where: { id, draftId, status: 'READY' },
      select: { bytes: true },
    });
    if (!row?.bytes) throw new NotFoundException('Image asset not found');
    return Buffer.from(row.bytes);
  }

  private latestBrief(tx: Prisma.TransactionClient, draftId: string) {
    return tx.visualBriefRevision.findFirst({
      where: { draftId },
      orderBy: { revision: 'desc' },
    });
  }

  private async lockDraft(tx: Prisma.TransactionClient, id: string) {
    const [draft] = await tx.$queryRaw<
      {
        revision: number;
        copyRevision: number;
        platform: string | null;
        format: string;
        brand: string;
        topic: string;
        text: string;
        copyRunId: string;
      }[]
    >`
      SELECT revision, "copyRevision", platform, format, brand, topic, text, "copyRunId" FROM "ContentDraft"
      WHERE id = ${id} FOR UPDATE
    `;
    if (!draft) throw new NotFoundException('Draft not found');
    return draft;
  }

  private async currentBrief(
    tx: Prisma.TransactionClient,
    draftId: string,
    copyRevision: number,
  ) {
    const brief = await this.latestBrief(tx, draftId);
    if (!brief || brief.draftRevision !== copyRevision)
      throw new ConflictException('Prepare a current visual brief first');
    const [brand] = await tx.$queryRaw<{ revision: number }[]>`
      SELECT revision FROM "BrandProfile" WHERE id = ${brief.brandId} FOR SHARE
    `;
    if (brand?.revision !== brief.brandRevision)
      throw new ConflictException(
        'Brand DNA changed. Update the visual brief first',
      );
    return brief;
  }

  private async assertAutomaticImage(
    tx: Prisma.TransactionClient,
    draftId: string,
    scope: AutomaticImageScope,
    reserving: boolean,
  ) {
    await tx.$queryRaw`SELECT id FROM "AutomationPolicy" WHERE id = 'owner' FOR SHARE`;
    const policy = await tx.automationPolicy.findUnique({ where: { id: 'owner' } });
    if (
      !policy?.setupCompleted || !policy.setupAutoRender || policy.officePaused ||
      policy.emergencyStop || policy.revision !== scope.policyRevision ||
      policy.setupBrandId !== scope.brandId ||
      process.env.ENABLE_LOCAL_SCHEDULER !== 'true'
    ) throw new ConflictException('Automatic creative preparation is disabled');

    const office = await tx.brandOffice.findUnique({ where: { brandId: scope.brandId } });
    const platforms = channelSchedules(policy, office?.channel).filter(({ times }) => times.length).map(({ platform }) => platform);
    if (!office || office.paused || !platforms.length)
      throw new ConflictException('Brand creative preparation is unavailable');

    const now = new Date();
    const day = localDay(now);
    const [eligible] = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT d.id FROM "ContentDraft" d
      JOIN "AgentRun" r ON r.id = d."copyRunId"
      LEFT JOIN "ContentOpportunity" o ON o.id = d."opportunityId"
      LEFT JOIN "WorkflowTask" t ON t.id = d."productionTaskId"
      LEFT JOIN "WorkflowPlan" w ON w.id = t."workflowId"
      WHERE d.id = ${draftId}
        AND r."brandId" = ${scope.brandId}
        AND (o.id IS NULL OR o."brandId" = ${scope.brandId})
        AND (w.id IS NULL OR (w."brandId" = ${scope.brandId} AND w."officeManaged"))
        AND d.platform = ANY(${platforms}::text[])
        AND COALESCE(d."recommendedMedia", lower(COALESCE(o.format, d.format))) NOT IN ('carousel', 'video', 'reels')
        AND (d."productionTaskId" IS NULL OR t.status = 'COMPLETED')
        AND d."activeImageId" IS NULL
        AND d.image IS NULL
        AND d."publishingTaskId" IS NULL
        AND d."publishingProjectId" IS NULL
        AND NOT d."publishingTextOnly"
        AND (NOT d."automaticHold" OR COALESCE(o.urgent, false))
        AND (NOT d."automaticHold" OR cardinality(d."sourceUrls") > 0)
        AND (o.id IS NULL OR (o."startDate" <= ${day} AND o."endDate" >= ${day}))
        AND d."createdAt" >= ${new Date(+now - office.freshnessDays * 86400000)}
        AND NOT EXISTS (SELECT 1 FROM "Publication" p WHERE p."draftId" = d.id)
        AND NOT EXISTS (
          SELECT 1 FROM "OfficeInboxItem" i
          WHERE i."dedupeKey" = 'urgent-draft:' || d.id
            AND i.status IN ('archived', 'resolved')
        )
      FOR UPDATE OF d
    `;
    if (!eligible) throw new ConflictException('Draft is no longer eligible for automatic media');
    if (reserving) {
      const existing = await tx.draftImageAsset.findFirst({ where: { draftId }, select: { id: true } });
      if (existing) throw new ConflictException('Draft already has an image preparation attempt');
    }
  }

  async prepare(
    draftId: string,
    input: PrepareImage,
    upload?: Buffer,
    automatic?: AutomaticImageScope,
  ) {
    if (automatic && (input.kind !== 'RENDERED' || input.expectedRevision === undefined))
      throw new BadRequestException('Invalid automatic image request');
    const { requestId, kind, expectedRevision, sourceUrl, rightsConfirmed } =
      input;
    if (
      kind !== 'SOURCE' &&
      (sourceUrl !== undefined || rightsConfirmed !== undefined)
    )
      throw new BadRequestException('Source details require a source import');
    const watermark = input.watermark?.trim()
      ? normalizeBrandCasing(input.watermark.trim())
      : undefined;
    const watermarkPosition = watermark
      ? (input.watermarkPosition ?? 'bottom-right')
      : undefined;
    const fingerprint = createHash('sha256')
      .update(
        JSON.stringify([
          draftId,
          kind,
          expectedRevision,
          watermark,
          watermarkPosition,
          sourceUrl,
          rightsConfirmed,
          automatic ? undefined : input.customPrompt?.trim() || undefined,
          automatic,
        ]),
      )
      .update(upload ?? Buffer.alloc(0))
      .digest('hex');
    const reservation = await this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(723012657, hashtext(${requestId}))`;
      const existing = await tx.draftImageAsset.findUnique({
        where: { requestId },
        omit: { bytes: true },
      });
      if (existing) {
        const { requestFingerprint, ...asset } = existing;
        if (requestFingerprint !== fingerprint)
          throw new ConflictException('Request ID already used');
        return { asset };
      }
      if (automatic) await this.assertAutomaticImage(tx, draftId, automatic, true);
      const draft = await this.lockDraft(tx, draftId);
      if (expectedRevision !== undefined && expectedRevision !== draft.revision)
        throw new ConflictException('Draft revision changed');
      let brief: VisualBriefRevision | null = null;
      let prompt: string | undefined;
      let localReason: string | undefined;
      const brandProfile =
        kind === 'GENERATED' && tx.brandProfile?.findFirst
          ? await tx.brandProfile
              .findFirst({
                where: { name: { equals: draft.brand, mode: 'insensitive' } },
                select: { researchPriorities: true, keywords: true },
              })
              .catch(() => null)
          : null;
      const brandPriorities =
        brandProfile?.researchPriorities &&
        typeof brandProfile.researchPriorities === 'object' &&
        !Array.isArray(brandProfile.researchPriorities)
          ? (brandProfile.researchPriorities as Record<string, unknown>)
          : null;
      const dynamicVisualStyle =
        typeof brandPriorities?.visualStyle === 'string' && brandPriorities.visualStyle.trim()
          ? brandPriorities.visualStyle.trim()
          : null;
      const isTechTunez = !dynamicVisualStyle && /techtunez/i.test(draft.brand);
      let recentStyleId: string | undefined;
      if (kind === 'GENERATED' && isTechTunez) {
        const recent = await tx.draftImageAsset.findFirst({
          where: {
            kind: 'GENERATED',
            prompt: { not: null },
            draft: {
              brand: { equals: draft.brand, mode: 'insensitive' },
              platform: draft.platform,
            },
          },
          orderBy: { createdAt: 'desc' },
          select: { prompt: true },
        }).catch(() => null);
        recentStyleId = detectStyleId(recent?.prompt);
      }
      const nextStyleSuffix = () =>
        dynamicVisualStyle
          ? `${dynamicVisualStyle}. ${TECHTUNEZ_IMAGE_GUARDRAILS}`
          : buildTechTunezStyleSuffix(
              pickTechTunezStyle({
                key: `${draft.brand}:${draft.platform ?? 'general'}`,
                excludeId: recentStyleId,
                seed: `${draft.topic}:${requestId}`,
              }),
            );

      if (kind === 'GENERATED' || kind === 'SOURCE') {
        const allowLocalFallback = !input.disableLocalFallback;
        try {
          brief = await this.currentBrief(tx, draftId, draft.copyRevision);
        } catch (error) {
          const explicitPrompt = !automatic ? stripHtmlTags(input.customPrompt ?? '').trim() : undefined;
          if (kind === 'GENERATED' && explicitPrompt && error instanceof ConflictException) {
            prompt = input.disableLocalFallback
              ? explicitPrompt.slice(0, 900)
              : isTechTunez
                ? fitFluxPrompt(explicitPrompt, nextStyleSuffix())
                : fitFluxPrompt(explicitPrompt, TECHTUNEZ_IMAGE_GUARDRAILS, 900);
          } else {
            if (kind !== 'GENERATED' || !allowLocalFallback || !this.generation.localFallbackAvailable || !(error instanceof ConflictException))
              throw error;
            localReason = 'Vizual reja tayyor emas. Lokal grafik ishlatildi.';
          }
        }
      }
      if (kind === 'GENERATED') {
        const running = await tx.draftImageAsset.findFirst({
          where: {
            draftId,
            kind,
            status: 'RUNNING',
            createdAt: { gt: new Date(Date.now() - interruptionMs) },
          },
          select: { id: true },
        });
        if (running)
          throw new ConflictException('Image generation already running');
      }
      if (brief) {
        const visual = brief.brief as unknown as VisualBrief;
        if (kind === 'SOURCE') {
          if (
            !rightsConfirmed ||
            !sourceUrl ||
            !(brief.sources as unknown as VisualSource[]).some(
              ({ mediaUrls }) => mediaUrls.includes(sourceUrl),
            )
          )
            throw new BadRequestException(
              'Select a recorded image and confirm usage rights',
            );
        } else {
          const core = [
            visual.imagePrompt,
            'Composition: ' + visual.composition,
            ...(isTechTunez ? [] : ['Brand direction: ' + visual.branding, 'Palette: ' + visual.palette.join(', ')]),
            'Compose for ' + visual.aspectRatio + ' with safe margins.',
          ].join('\n');
          prompt = isTechTunez
            ? fitFluxPrompt(core, nextStyleSuffix())
            : fitFluxPrompt(core, TECHTUNEZ_IMAGE_GUARDRAILS);
        }
      }
      const size = imageDimensions(draft.platform, draft.format);
      const asset = await tx.draftImageAsset.create({
        data: {
          requestId,
          requestFingerprint: fingerprint,
          draftId,
          kind,
          status: 'RUNNING',
          draftRevision: draft.revision,
          visualRevision: brief?.revision,
          prompt,
          sourceUrl,
          ...size,
          watermark,
          watermarkPosition,
        },
        omit: metadata,
      });
      return { asset, draft, size, localReason };
    });
    const { asset, draft, size } = reservation;
    if (!draft || !size) return receipt(asset);
    const finish = (status: 'FAILED' | 'BLOCKED', detail: string) =>
      this.db.draftImageAsset.update({
        where: { id: asset.id },
        data: { status, detail },
        omit: metadata,
      });

    try {
      let bytes: Buffer | undefined;
      let localReason = reservation.localReason;
      switch (kind) {
        case 'GENERATED': {
          const allowLocalFallback = !input.disableLocalFallback;
          if (await this.emergencyStopped())
            return finish('BLOCKED', 'Emergency stop is active.');
          const unavailable = 'No verified image provider without paid overage is available.';
          const quotaUnavailable = 'Image provider quota is unavailable.';
          const provider = localReason ? null : await this.generation.eligible();
          if (!localReason && !provider) {
            if (!allowLocalFallback || !this.generation.localFallbackAvailable) return finish('BLOCKED', unavailable);
            localReason = 'Bepul AI provayderi tasdiqlanmadi. Lokal grafik ishlatildi.';
          }
          if (provider) {
            if (!(await this.generation.reserve(provider))) {
              if (!allowLocalFallback || !provider.adapter.localFallback) return finish('BLOCKED', quotaUnavailable);
              localReason = 'AI rasm limiti mavjud emas. Lokal grafik ishlatildi.';
            } else {
              await this.db.draftImageAsset.update({
                where: { id: asset.id },
                data: { provider: provider.adapter.name, model: provider.adapter.model },
                select: { id: true },
              });
              if (await this.emergencyStopped())
                return finish('BLOCKED', 'Emergency stop is active.');
              try {
                const signal = AbortSignal.timeout(75_000);
                bytes = await provider.adapter.generate({
                  ...size, prompt: asset.prompt!, requestId, signal,
                });
                signal.throwIfAborted();
              } catch (error) {
                if (!allowLocalFallback || !provider.adapter.localFallback) throw error;
                localReason = 'AI rasm tayyorlanmadi. Lokal grafik ishlatildi.';
              }
            }
          }
          if (localReason) {
            if (await this.emergencyStopped())
              return finish('BLOCKED', 'Emergency stop is active.');
            bytes = await this.renderLocal(draft, size);
          }
          break;
        }
        case 'SOURCE':
          if (await this.emergencyStopped())
            return finish('BLOCKED', 'Emergency stop is active.');
          bytes = await this.sources.readImage(sourceUrl!);
          break;
        case 'UPLOAD':
          if (!upload?.length)
            throw new BadRequestException('Image file is required');
          bytes = upload;
          break;
        case 'RENDERED': {
          bytes = await this.renderLocal(draft, size);
          break;
        }
      }
      if (!bytes) throw new BadRequestException('Image data is missing');
      const png = await normalizeImage(
        bytes,
        size,
        watermark && watermarkPosition
          ? { text: watermark, position: watermarkPosition }
          : undefined,
      );
      return await this.db.$transaction(async (tx) => {
        if (automatic) await this.assertAutomaticImage(tx, draftId, automatic, false);
        const current = await this.lockDraft(tx, draftId);
        if (current.revision !== asset.draftRevision)
          throw new ConflictException(
            'Draft changed while the image was being prepared.',
          );
        if (
          !localReason && asset.visualRevision !== null &&
          (await this.currentBrief(tx, draftId, current.copyRevision))
            .revision !== asset.visualRevision
        )
          throw new ConflictException(
            'Visual brief changed while the image was being prepared.',
          );
        const saved = await tx.draftImageAsset.update({
          where: { id: asset.id },
          data: {
            status: 'READY',
            ...(localReason ? {
              kind: 'RENDERED', detail: localReason, visualRevision: null,
              provider: null, model: null, prompt: null,
            } : {}),
            bytes: new Uint8Array(png),
            appliedRevision: current.revision + 1,
          },
          omit: metadata,
        });
        await tx.contentDraft.update({
          where: { id: draftId },
          data: { activeImageId: asset.id, publishingTextOnly: false, revision: { increment: 1 } },
          select: { id: true },
        });
        return saved;
      });
    } catch (error) {
      return finish(
        'FAILED',
        error instanceof ConflictException ||
          error instanceof BadRequestException
          ? error.message
          : 'Image preparation failed. The current draft image is still available.',
      );
    }
  }

  private async renderLocal(
    draft: Pick<ContentDraft, 'copyRunId' | 'brand' | 'topic' | 'text'>,
    size: ReturnType<typeof imageDimensions>,
  ) {
    const run = await this.db.agentRun.findUnique({
      where: { id: draft.copyRunId }, select: { brandId: true },
    });
    const dna = await this.db.brandProfile.findFirst({
      where: run?.brandId ? { id: run.brandId } : { name: draft.brand },
      select: { name: true, tone: true, keywords: true },
    });
    const brand = normalizeBrandCasing(dna?.name ?? draft.brand);
    const direction = [brand, dna?.tone, ...(dna?.keywords ?? [])].join(' ').toLowerCase();
    const theme = /techtunez|texnolog|technolog|dastur|software|digital|\bai\b/.test(direction)
      ? 'technology' : /creative|ijodiy|playful|rang-barang/.test(direction) ? 'creative' : 'minimal';
    return this.renderer.render({
      title: stripHtmlTags(draft.topic),
      subtitle: graphicSubtitle(draft.text, draft.topic),
      brand,
      theme,
      format: size.height > size.width ? 'portrait' : 'square',
    });
  }

  private async emergencyStopped() {
    const policy = await this.db.automationPolicy.findUnique({
      where: { id: 'owner' },
      select: { emergencyStop: true },
    });
    return !!policy?.emergencyStop;
  }
}
