import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { openAsBlob } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import sharp from 'sharp';
import { DatabaseService } from '../database/database.service';
import { draftVideoPath } from '../creative/real-media.service';
import { StudioService } from '../studio/studio.service';
import { TelegramService } from './telegram.service';
import { probe } from '../studio/local-media';
import type { PublicationPlatform } from './delivery';
import {
  appendChannelFooter,
  channelFooterFor,
  escapeHtmlText,
  hasChannelFooter,
  normalizeChannelHandle,
  sanitizeTelegramHtml,
  stripTrailingChannelFooter,
  truncateTelegramHtml,
} from './telegram-html';

type Manifest =
  | { kind: 'text'; caption: string }
  | { kind: 'images'; caption: string; images: Buffer[] }
  | { kind: 'video'; caption: string; video: Blob };

const TELEGRAM_MEDIA_CAPTION_LIMIT = 1024;
const TELEGRAM_TEXT_LIMIT = 4096;

export function fitTelegramMediaCaption(
  text: string,
  sourceUrls: readonly string[] = [],
  limit = TELEGRAM_MEDIA_CAPTION_LIMIT,
  channelHandle?: string | null,
): string {
  const safeBody = sanitizeTelegramHtml(text.trim());
  const urls = sourceUrls.map((url) => escapeHtmlText(url.trim())).filter(Boolean);
  const fullWithoutFooter = [safeBody, ...urls].filter(Boolean).join('\n\n');
  const activeFooter = channelFooterFor(channelHandle);
  const alreadyHasFooter = !activeFooter || hasChannelFooter(fullWithoutFooter, channelHandle);

  if (!fullWithoutFooter) return '';
  if (fullWithoutFooter.length + (alreadyHasFooter ? 0 : activeFooter.length) <= limit) {
    return `${fullWithoutFooter}${alreadyHasFooter ? '' : activeFooter}`.trim();
  }

  // Strip a trailing footer from the body before trimming so it is cleanly preserved once at the end.
  const bodyForTrim = stripTrailingChannelFooter(safeBody, channelHandle);
  const bodyStillHasFooter = !activeFooter || hasChannelFooter(bodyForTrim, channelHandle);
  const footer = bodyStillHasFooter ? '' : activeFooter;

  const keptUrls = [...urls];
  const minBodyReserve = bodyForTrim ? Math.min(40, bodyForTrim.length) : 0;
  while (keptUrls.length > 0) {
    const suffixLen = (bodyForTrim ? 2 : 0) + keptUrls.join('\n\n').length + footer.length;
    if (suffixLen + minBodyReserve <= limit) break;
    keptUrls.pop();
  }

  const urlsBlock = keptUrls.length ? `${bodyForTrim ? '\n\n' : ''}${keptUrls.join('\n\n')}` : '';
  const suffix = `${urlsBlock}${footer}`;
  const bodyBudget = limit - suffix.length;
  const fittedBody = bodyForTrim ? truncateTelegramHtml(bodyForTrim, bodyBudget) : '';
  return `${fittedBody}${suffix}`.trim();
}

@Injectable()
export class PublicationMediaService {
  private readonly chatHandleCache = new Map<string, string>();

  constructor(
    private readonly db: DatabaseService,
    private readonly studio: StudioService,
    @Optional() private readonly telegram?: TelegramService,
  ) {}

  async attach(
    draftId: string,
    revision: number,
    selection: {
      mode: 'studio' | 'text' | 'image';
      projectId?: string;
      taskId?: string;
    },
  ) {
    const draft = await this.db.contentDraft.findUnique({
      where: { id: draftId },
    });
    if (!draft) throw new NotFoundException('Draft not found');
    if (draft.revision !== revision)
      throw new ConflictException('Draft revision changed');
    if (selection.mode === 'text' && draft.platform !== 'telegram')
      throw new BadRequestException(
        'Select a Telegram draft for text-only publishing',
      );
    let publishingProjectId: string | null = null;
    let publishingTaskId: string | null = null;
    if (selection.mode === 'studio') {
      if (
        !selection.projectId ||
        !selection.taskId ||
        (draft.platform !== 'telegram' && draft.platform !== 'instagram')
      )
        throw new BadRequestException(
          'Select a platform-bound draft and a Studio render',
        );
      await this.studioMedia(
        draftId,
        draft.platform,
        selection.projectId,
        selection.taskId,
      );
      publishingProjectId = selection.projectId;
      publishingTaskId = selection.taskId;
    }
    const changed = await this.db.contentDraft.updateMany({
      where: { id: draftId, revision },
      data: {
        revision: { increment: 1 },
        publishingProjectId,
        publishingTaskId,
        publishingTextOnly: selection.mode === 'text',
      },
    });
    if (!changed.count) throw new ConflictException('Draft revision changed');
    return {
      revision: revision + 1,
      publishingProjectId,
      publishingTaskId,
      publishingTextOnly: selection.mode === 'text',
    };
  }

  async prepare(
    id: string,
    platform: PublicationPlatform,
    revision?: number,
    allowTextOnlyFallback = false,
    targetId?: string,
  ): Promise<Manifest> {
    const draft = await this.db.contentDraft.findUnique({
      where: { id },
      include: { activeImage: { select: { bytes: true } } },
    });
    if (!draft) throw new NotFoundException('Draft not found');
    if (revision !== undefined && draft.revision !== revision)
      throw new ConflictException('Draft revision changed');
    if (draft.platform && draft.platform !== platform)
      throw new BadRequestException('Draft platform mismatch');
    const explicitText = draft.publishingTextOnly;
    if (explicitText && platform !== 'telegram')
      throw new BadRequestException('Instagram requires media');
    const image = draft.activeImage?.bytes ?? draft.image;
    const hasStudio = Boolean(draft.publishingProjectId && draft.publishingTaskId);
    const hasImage = Boolean(image?.length);
    const text =
      explicitText ||
      (allowTextOnlyFallback && platform === 'telegram' && !hasStudio && !hasImage);
    const limit = platform === 'instagram' ? 2200 : text ? TELEGRAM_TEXT_LIMIT : TELEGRAM_MEDIA_CAPTION_LIMIT;
    let caption: string;
    const channelHandle =
      platform === 'telegram' ? await this.resolveTelegramHandle(draft.brand, targetId) : null;
    if (platform === 'telegram' && !text) {
      caption = fitTelegramMediaCaption(draft.text, draft.sourceUrls ?? [], limit, channelHandle);
    } else if (platform === 'telegram' && text) {
      const raw = [draft.text, ...(draft.sourceUrls ?? [])].join('\n\n').trim();
      if (!raw || raw.length > limit) {
        caption = raw;
      } else {
        const sanitized = sanitizeTelegramHtml(raw);
        const withFooter = appendChannelFooter(sanitized, channelHandle);
        caption = withFooter.length <= limit
          ? withFooter
          : fitTelegramMediaCaption(draft.text, draft.sourceUrls ?? [], limit, channelHandle);
      }
    } else {
      caption = [draft.text, ...(draft.sourceUrls ?? [])].join('\n\n').trim();
    }
    if (!caption || caption.length > limit)
      throw new BadRequestException(
        'Caption exceeds the platform limit or is empty',
      );
    if (text) return { kind: 'text', caption };
    if (draft.publishingProjectId && draft.publishingTaskId)
      return {
        ...(await this.studioMedia(
          id,
          platform,
          draft.publishingProjectId,
          draft.publishingTaskId,
        )),
        caption,
      };
    if (draft.activeImageId && this.db.draftImageAsset?.findUnique) {
      const activeAsset = await this.db.draftImageAsset.findUnique({
        where: { id: draft.activeImageId },
        select: { provider: true, status: true, detail: true },
      });
      if (
        activeAsset?.status === 'READY' &&
        (activeAsset.provider === 'real-video' || activeAsset.detail?.startsWith('Real video'))
      ) {
        const videoFile = draftVideoPath(id);
        const info = await stat(videoFile).catch(() => null);
        if (info?.isFile() && info.size > 0 && info.size <= (platform === 'telegram' ? 45_000_000 : 200_000_000)) {
          return {
            kind: 'video',
            video: await openAsBlob(videoFile, { type: 'video/mp4' }),
            caption,
          };
        }
      }
    }
    if (!image?.length)
      throw new BadRequestException('Publication requires a draft with media');
    const bytes = Buffer.from(image);
    await this.validateImage(bytes);
    return { kind: 'images', caption, images: [bytes] };
  }

  private async resolveHandleFromTargetId(rawTargetId?: string | null): Promise<string | null> {
    const trimmed = rawTargetId?.trim();
    if (!trimmed) return null;
    const direct = normalizeChannelHandle(trimmed);
    if (direct) return direct;
    const cached = this.chatHandleCache.get(trimmed);
    if (cached) return cached;
    if (this.telegram?.getChatUsername) {
      const resolved = await this.telegram.getChatUsername(trimmed).catch(() => null);
      const normalized = normalizeChannelHandle(resolved);
      if (normalized) {
        this.chatHandleCache.set(trimmed, normalized);
        return normalized;
      }
    }
    return null;
  }

  private async resolveTelegramHandle(
    brandName?: string | null,
    explicitTargetId?: string | null,
  ): Promise<string | null> {
    try {
      if (this.db?.brandProfile?.findFirst) {
        const brand = brandName
          ? await this.db.brandProfile.findFirst({
              where: { name: { equals: brandName, mode: 'insensitive' } },
              select: { researchPriorities: true },
            })
          : await this.db.brandProfile.findFirst({
              orderBy: { createdAt: 'asc' },
              select: { researchPriorities: true },
            });
        const dna = brand?.researchPriorities as Record<string, unknown> | null | undefined;
        const fromDna = normalizeChannelHandle(
          typeof dna?.telegramHandle === 'string'
            ? dna.telegramHandle
            : typeof dna?.channelUsername === 'string'
              ? dna.channelUsername
              : null,
        );
        if (fromDna) return fromDna;
      }
      const fromExplicit = await this.resolveHandleFromTargetId(explicitTargetId);
      if (fromExplicit) return fromExplicit;

      if (this.db?.integrationTarget?.findFirst) {
        const target = await this.db.integrationTarget.findFirst({
          where: { platform: 'telegram' },
          select: { targetId: true },
        });
        const fromTarget = await this.resolveHandleFromTargetId(target?.targetId);
        if (fromTarget) return fromTarget;
      }
      const fromEnvTarget = await this.resolveHandleFromTargetId(process.env.TELEGRAM_CHANNEL_ID);
      if (fromEnvTarget) return fromEnvTarget;
    } catch {
      /* fall back to env or omit footer */
    }
    return normalizeChannelHandle(process.env.TELEGRAM_CHANNEL_HANDLE);
  }

  private async validateImage(bytes: Buffer) {
    if (!bytes.length || bytes.length > 10_000_000)
      throw new BadRequestException('Image exceeds 10 MB');
    const image = await sharp(bytes, { limitInputPixels: 20_000_000 })
      .metadata()
      .catch(() => null);
    if (
      !image?.width ||
      !image.height ||
      !['png', 'jpeg'].includes(image.format) ||
      image.width + image.height > 10000 ||
      Math.max(image.width / image.height, image.height / image.width) > 20
    )
      throw new BadRequestException('Invalid PNG or JPEG dimensions');
  }

  private async studioMedia(
    draftId: string,
    platform: PublicationPlatform,
    id: string,
    taskId: string,
  ): Promise<
    { kind: 'images'; images: Buffer[] } | { kind: 'video'; video: Blob }
  > {
    const project = await this.studio.project(id);
    if (project.draftId !== draftId || project.platform !== platform)
      throw new BadRequestException(
        'Render must belong to this draft and platform',
      );
    if (project.kind === 'carousel') {
      const slides = await this.studio.slideCollection(id, taskId);
      return {
        kind: 'images',
        images: await Promise.all(
          slides.map(async ({ path }) => {
            if ((await stat(path)).size > 10_000_000)
              throw new BadRequestException('Slide exceeds 10 MB');
            const image = await readFile(path);
            await this.validateImage(image);
            return image;
          }),
        ),
      };
    }
    const path = await this.studio.renderedMedia(id, taskId, 'video.mp4');
    if (
      (await stat(path)).size >
      (platform === 'telegram' ? 50_000_000 : 200_000_000)
    )
      throw new BadRequestException(
        'Video exceeds the configured delivery size limit',
      );
    const video = await probe(path);
    if (
      platform === 'instagram' &&
      (video.width !== 1080 || video.height !== 1920 || video.duration < 3)
    )
      throw new BadRequestException(
        'Instagram video requires a vertical 1080×1920 MP4 at least three seconds long',
      );
    if (video.videoCodec !== 'h264')
      throw new BadRequestException('Expected H.264 video');
    return {
      kind: 'video',
      video: await openAsBlob(path, { type: 'video/mp4' }),
    };
  }
}
