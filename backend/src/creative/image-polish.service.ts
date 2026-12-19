import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import sharp from 'sharp';
import { DatabaseService } from '../database/database.service';
import { normalizeChannelHandle } from '../publishing/telegram-html';

export function stripEditorialHtmlTags(input: string): string {
  if (!input) return '';
  return input
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/?[a-zA-Z][^<>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

export type ImagePolishMode = 'clean' | 'editorial';
export type ImagePolishAspect = '4:5' | '1:1';

export interface ImagePolishOptions {
  mode: ImagePolishMode;
  headline?: string;
  brandHandle?: string | null;
  aspect?: ImagePolishAspect;
}

export interface PolishedPhotoResult {
  buffer: Buffer;
  width: number;
  height: number;
}

const DRAFT_ORIGINALS_DIR = resolve(process.cwd(), 'data', 'draft-originals');

export function draftOriginalPhotoPath(draftId: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(draftId)) {
    throw new BadRequestException('Invalid draft ID');
  }
  return resolve(DRAFT_ORIGINALS_DIR, `${draftId}.bin`);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function wrapHeadlineLines(rawHeadline: string, maxCharsPerLine = 26, maxLines = 2): string[] {
  const clean = stripEditorialHtmlTags(rawHeadline).replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const words = clean.split(' ');
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxCharsPerLine) {
      current = candidate;
    } else if (!current) {
      lines.push(`${word.slice(0, maxCharsPerLine - 1)}…`);
    } else {
      lines.push(current);
      current = word;
    }
    if (lines.length === maxLines) break;
  }

  if (lines.length < maxLines && current) {
    lines.push(current);
  } else if (lines.length === maxLines && current) {
    const joinedWords = words.join(' ');
    const renderedSoFar = lines.join(' ');
    if (renderedSoFar.length < joinedWords.length) {
      const last = lines[maxLines - 1];
      lines[maxLines - 1] =
        last.length >= maxCharsPerLine
          ? `${last.slice(0, maxCharsPerLine - 1).trimEnd()}…`
          : `${last.replace(/[,;:\-–—]+$/, '')}…`;
    }
  }

  return lines.slice(0, maxLines);
}

function buildVignetteSvg(width: number, height: number): Buffer {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <radialGradient id="proVignette" cx="50%" cy="46%" r="68%">
        <stop offset="58%" stop-color="#000000" stop-opacity="0"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0.28"/>
      </radialGradient>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#proVignette)"/>
  </svg>`;
  return Buffer.from(svg);
}

function buildEditorialOverlaySvg(
  width: number,
  height: number,
  headline?: string,
  brandHandle?: string | null,
): Buffer {
  const lines = wrapHeadlineLines(headline ?? '', width >= 1080 ? 27 : 24, 2);
  const handle = normalizeChannelHandle(brandHandle);

  const fontSize = 54;
  const lineHeight = 68;
  const bottomPad = 76;
  const textBlockHeight = lines.length * lineHeight;
  const firstLineY = height - bottomPad - textBlockHeight + fontSize;
  const accentY = firstLineY - fontSize - 24;

  const pillWidth = handle ? Math.min(360, Math.max(150, handle.length * 16 + 48)) : 0;
  const handlePill = handle
    ? `<g>
        <rect x="44" y="44" width="${pillWidth}" height="48" rx="24" fill="#0a0e18" fill-opacity="0.62" stroke="#ffffff" stroke-opacity="0.22" stroke-width="1.5"/>
        <text x="${44 + pillWidth / 2}" y="76" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="24" font-weight="700" fill="#ffffff" fill-opacity="0.94">${escapeXml(handle)}</text>
      </g>`
    : '';

  const headlineNodes = lines
    .map(
      (line, index) =>
        `<text x="56" y="${firstLineY + index * lineHeight}" font-family="DejaVu Sans, sans-serif" font-size="${fontSize}" font-weight="700" fill="#ffffff" filter="url(#txtShadow)">${escapeXml(line)}</text>`,
    )
    .join('\n');

  const accentBar = lines.length
    ? `<rect x="56" y="${accentY}" width="76" height="5" rx="2.5" fill="#38bdf8"/>`
    : '';

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <linearGradient id="editorialScrim" x1="0%" y1="45%" x2="0%" y2="100%">
        <stop offset="0%" stop-color="#070a12" stop-opacity="0"/>
        <stop offset="48%" stop-color="#070a12" stop-opacity="0.52"/>
        <stop offset="100%" stop-color="#070a12" stop-opacity="0.90"/>
      </linearGradient>
      <filter id="txtShadow" x="-10%" y="-10%" width="120%" height="120%">
        <feDropShadow dx="0" dy="3" stdDeviation="6" flood-color="#000000" flood-opacity="0.55"/>
      </filter>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#editorialScrim)"/>
    ${handlePill}
    ${accentBar}
    ${headlineNodes}
  </svg>`;
  return Buffer.from(svg);
}

/**
 * Pure Sharp Pro-Edit pipeline for real photography:
 * - Smart attention-weighted crop (4:5 1080x1350 default, or 1:1 1080x1080)
 * - Subtle Lightroom-style contrast, clarity sharpen, +7% saturation, soft vignette
 * - Two modes: 'clean' (pure graded photo) and 'editorial' (magazine card with scrim, HTML-stripped headline, accent bar & optional @handle pill)
 */
export async function polishPhotoBuffer(
  buffer: Buffer,
  options: ImagePolishOptions,
): Promise<PolishedPhotoResult> {
  if (!buffer?.length) {
    throw new BadRequestException('Rasm fayli bo‘sh.');
  }
  const meta = await sharp(buffer, { limitInputPixels: 24_000_000 })
    .metadata()
    .catch(() => null);
  if (!meta?.width || !meta.height || meta.width < 200 || meta.height < 200) {
    throw new BadRequestException('Rasm o‘lchami juda kichik (kamida 200×200 px kerak).');
  }

  const width = 1080;
  const height = options.aspect === '1:1' ? 1080 : 1350;

  const overlays: sharp.OverlayOptions[] = [
    { input: buildVignetteSvg(width, height) },
  ];
  if (options.mode === 'editorial') {
    overlays.push({
      input: buildEditorialOverlaySvg(width, height, options.headline, options.brandHandle),
    });
  }

  const output = await sharp(buffer, { limitInputPixels: 24_000_000 })
    .rotate()
    .resize(width, height, {
      fit: 'cover',
      position: sharp.strategy.attention,
    })
    .modulate({ saturation: 1.07, brightness: 1.01 })
    .linear(1.06, -4)
    .sharpen({ sigma: 0.9, m1: 0.8, m2: 1.6 })
    .composite(overlays)
    .jpeg({ quality: 90, mozjpeg: true })
    .toBuffer();

  return { buffer: output, width, height };
}

@Injectable()
export class ImagePolishService {
  constructor(private readonly db: DatabaseService) {}

  async saveOriginalPhoto(draftId: string, rawBuffer: Buffer): Promise<void> {
    await mkdir(DRAFT_ORIGINALS_DIR, { recursive: true, mode: 0o700 });
    await writeFile(draftOriginalPhotoPath(draftId), rawBuffer, { mode: 0o600 });
  }

  async polish(buffer: Buffer, options: ImagePolishOptions): Promise<PolishedPhotoResult> {
    return polishPhotoBuffer(buffer, options);
  }

  async polishDraftPhoto(
    draftId: string,
    input: { mode: ImagePolishMode; headline?: string; aspect?: ImagePolishAspect },
  ) {
    const mode: ImagePolishMode = input.mode === 'editorial' ? 'editorial' : 'clean';
    const draft = await this.db.contentDraft.findUnique({
      where: { id: draftId },
      include: { activeImage: { select: { bytes: true, sourceUrl: true, provider: true } } },
    });
    if (!draft) throw new NotFoundException('Draft not found');

    if (draft.activeImage?.provider === 'real-video') {
      throw new BadRequestException('Pro-Edit faqat rasmlar uchun ishlaydi.');
    }

    // Prefer untouched original buffer from disk so repeated clean <-> editorial switches never double-grade or stack text.
    const originalFromDisk = await readFile(draftOriginalPhotoPath(draftId)).catch(() => null);
    const activeBytes = draft.activeImage?.bytes ?? draft.image;
    const sourceBuffer = originalFromDisk?.length
      ? originalFromDisk
      : activeBytes?.length
        ? Buffer.from(activeBytes)
        : null;

    if (!sourceBuffer?.length) {
      throw new BadRequestException('Avval qoralamaga rasm biriktiring.');
    }

    if (!originalFromDisk?.length) {
      await this.saveOriginalPhoto(draftId, sourceBuffer).catch(() => undefined);
    }

    const brandHandle = mode === 'editorial' ? await this.resolveBrandHandle(draft.brand) : null;
    const headline = mode === 'editorial' ? (input.headline?.trim() || draft.topic) : undefined;
    const polished = await this.polish(sourceBuffer, {
      mode,
      headline,
      brandHandle,
      aspect: input.aspect ?? '4:5',
    });

    const reqId = `polish-${mode}:${randomUUID()}`;
    const asset = await this.db.draftImageAsset.create({
      data: {
        draftId: draft.id,
        requestId: reqId,
        requestFingerprint: reqId,
        kind: draft.activeImage?.sourceUrl ? 'SOURCE' : 'UPLOAD',
        status: 'READY',
        draftRevision: draft.revision,
        provider: mode === 'editorial' ? 'real-photo-editorial' : 'real-photo',
        width: polished.width,
        height: polished.height,
        bytes: new Uint8Array(polished.buffer),
        sourceUrl: draft.activeImage?.sourceUrl ?? null,
        detail: mode === 'editorial' ? 'Pro-Edit · Jurnal kartasi' : 'Pro-Edit · Toza kadr',
        appliedRevision: draft.revision + 1,
      },
    });

    await this.db.contentDraft.update({
      where: { id: draft.id },
      data: {
        image: new Uint8Array(polished.buffer),
        activeImageId: asset.id,
        publishingTextOnly: false,
        revision: { increment: 1 },
      },
    });

    return {
      ...asset,
      bytes: undefined,
      mode,
      mediaType: 'photo' as const,
    };
  }

  private async resolveBrandHandle(brandName?: string | null): Promise<string | null> {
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
      if (this.db?.integrationTarget?.findFirst) {
        const target = await this.db.integrationTarget.findFirst({
          where: { platform: 'telegram' },
          select: { targetId: true },
        });
        const fromTarget = normalizeChannelHandle(target?.targetId);
        if (fromTarget) return fromTarget;
      }
    } catch {
      /* ignore optional lookup error */
    }
    return normalizeChannelHandle(process.env.TELEGRAM_CHANNEL_HANDLE);
  }
}
