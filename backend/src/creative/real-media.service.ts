import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { lstat, mkdir, rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { DatabaseService } from '../database/database.service';
import { publicUrl } from '../research/public-url';
import { ImagePolishService, polishPhotoBuffer } from './image-polish.service';

export type RealMediaType = 'video' | 'photo';
export type RealMediaSourceBadge =
  | 'Yangilik videosi'
  | 'Maqola rasmi'
  | 'Wikimedia'
  | 'Openverse'
  | 'Pixabay'
  | 'Pexels';

export interface PixabayVideoCandidate {
  id: string;
  url: string;
  previewUrl: string;
  duration: number;
  width: number;
  height: number;
  tags: string;
}

export interface RealMediaCandidate {
  url: string;
  previewUrl: string;
  mediaType: RealMediaType;
  sourceBadge: RealMediaSourceBadge;
  title?: string;
  width?: number;
  height?: number;
}

export interface RealMediaSearchInput {
  query?: string;
  sourceUrls?: string[];
  mediaType?: 'all' | 'photo' | 'video';
}

export const TELEGRAM_MAX_VIDEO_BYTES = 45 * 1024 * 1024;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const FETCH_TIMEOUT_MS = 9_000;
const DOWNLOAD_TIMEOUT_MS = 25_000;
const DRAFT_VIDEOS_DIR = resolve(process.cwd(), 'data', 'draft-videos');

const SKIP_IMAGE_RE =
  /(?:favicon|apple-touch-icon|logo|avatar|icon|sprite|pixel|spacer|blank|1x1|badge|button|\.svg(?:\?|$)|\.ico(?:\?|$)|\.gif(?:\?|$))/i;

const STOP_WORDS = new Set([
  'va', 'uchun', 'bilan', 'haqida', 'yangi', 'bugun', 'qanday', 'nima', 'eng', 'katta',
  'the', 'and', 'for', 'with', 'about', 'how', 'what', 'new', 'today', 'this', 'that', 'from',
  'post', 'reel', 'reels', 'video', 'rasm', 'telegram', 'instagram', 'yangilik', 'yangiliklar',
]);

const UZ_GENERIC_WORDS = new Set([
  ...STOP_WORDS,
  "so'nggi", 'songgi', 'texnologik', 'texnologiya', 'texnologiyalar', 'trend', 'trendlar',
  'trendlari', 'yordamida', 'asosiy', 'muhim', 'rasmiy', 'haqiqiy', 'tezkor', 'samarali',
  'avtomatik', 'foydali', 'batafsil', 'xulosa', 'dunyoda', 'dunyo', 'dasturlash', 'dasturchi',
  'dasturchilar', 'foydalanuvchi', 'foydalanuvchilar', 'kompaniya', 'kompaniyalar', 'tizim',
  'tizimi', 'loyiha', 'model', 'modeli', 'versiya', 'ilova', 'xizmat', 'platforma', 'kanal',
  'obuna', 'kod', 'yozish', 'ishlash', 'qilish', 'olish', 'berish', "bo'lish", "bo'yicha",
  'orqali', 'endi', 'yana', 'ham', 'esa', 'lekin', 'ammo', 'chunki', 'agar', 'kabi', 'sifatida',
  'ichida', 'ustida', 'oldin', 'keyin', 'hozirda', 'hozir', 'kecha', 'ertaga', 'yil', 'yilda',
  'oyda', 'kunda', 'soat', 'daqiqa', 'soniya', 'raqamli', 'suniy', "sun'iy", 'intellekt',
  'aqlli', 'zamonaviy', 'kelajak', 'kelajagi', 'tahlil', 'sharh', 'maslahat', 'maslahatlar',
  'sir', 'sirlari', 'foyda', 'xato', 'xatolar', 'muammo', 'yechim', 'savol', 'javob', 'fakt',
  'faktlar', 'qiziqarli', 'ajoyib', "zo'r", 'juda', 'har', 'bir', 'ikki', 'uch',
  'salom', 'diqqat', 'eslatma', "e'lon", 'elon', 'start', 'boshlash', 'taqdim', 'etdi',
  'chiqardi', 'qildi', 'boshladi', "o'zgartirdi", 'yangiladi', "qo'shdi",
]);

const GENERIC_ACRONYMS = new Set([
  'IT', 'AI', 'ML', 'UI', 'UX', 'PR', 'HR', 'CEO', 'CTO', 'TV', 'UZ', 'US', 'UK', 'EU', 'FAQ', 'API', 'SDK', 'URL', 'HTML', 'CSS', 'JSON', 'SQL',
]);

const KNOWN_SINGLE_ENTITIES = new Set([
  'google', 'apple', 'microsoft', 'amazon', 'meta', 'tesla', 'nvidia', 'intel', 'amd',
  'qualcomm', 'samsung', 'xiaomi', 'huawei', 'sony', 'openai', 'anthropic', 'claude',
  'gemini', 'copilot', 'chatgpt', 'deepseek', 'perplexity', 'midjourney', 'cursor',
  'github', 'gitlab', 'cloudflare', 'docker', 'kubernetes', 'linux', 'android', 'python',
  'typescript', 'javascript', 'react', 'nextjs', 'nestjs', 'prisma', 'postgres', 'redis',
  'spacex', 'starlink', 'neuralink', 'playstation', 'xbox', 'nintendo', 'spotify',
  'netflix', 'youtube', 'telegram', 'instagram', 'whatsapp', 'tiktok', 'discord',
  'barcelona', 'madrid', 'juventus', 'arsenal', 'chelsea', 'liverpool', 'bayern',
  'milan', 'inter', 'psg', 'messi', 'ronaldo', 'mbappe', 'haaland', 'donnarumma',
  'bitcoin', 'ethereum', 'solana', 'binance',
]);

const UZ_TO_EN_TOPIC_PHRASES: Array<[RegExp, string]> = [
  [/\b(?:sun['’`ʻ]?iy\s+intellekt|neyro|llm|chatgpt|chatbot)\b/i, 'artificial intelligence'],
  [/\b(?:kiber|xavfsiz|xaker|parol|himoya)\b/i, 'cybersecurity'],
  [/\b(?:kripto|blokcheyn|bitcoin|toncoin|token)\b/i, 'cryptocurrency'],
  [/\b(?:smartfon|telefon|mobil|gadjet|planshet)\b/i, 'smartphone technology'],
  [/\b(?:futbol|football|chempion|liga|gol|darvoza|murabbiy|stadion)\b/i, 'football stadium'],
  [/\b(?:kosmos|fazo|raketa|sayyora|sun['’`ʻ]?iy\s+yo['’`ʻ]?ldosh)\b/i, 'space exploration'],
  [/\b(?:elektromobil|avtomobil|mashina|avto)\b/i, 'electric vehicle'],
  [/\b(?:robot|dron|avtonom)\b/i, 'robotics technology'],
  [/\b(?:startap|biznes|investitsiya|moliya|bozor)\b/i, 'startup business'],
  [/\b(?:dasturlash|dasturchi|kod|server|bulut|texnolog|it\b|trend)\b/i, 'software technology'],
];

/**
 * Strip all HTML tags (<b>, <i>, <code>, <tg-spoiler>, <a>, etc.) and decode common entities.
 */
export function stripHtmlTags(input: string): string {
  if (!input) return '';
  return input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?[a-zA-Z][^<>]*>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripUzbekSuffix(token: string): string {
  return token.replace(/['’`ʻ](?:ning|dan|da|ga|ni|lar|lari|dagi|dagilar|gacha|siz|lik)$/i, '');
}

function isCamelOrMixedCase(token: string): boolean {
  return /[a-z][A-Z]/.test(token) || /[A-Z]{2,}[a-z]/.test(token);
}

function isAllCapsEntity(token: string): boolean {
  return /^[A-Z][A-Z0-9-]{1,14}$/.test(token) && !GENERIC_ACRONYMS.has(token);
}

function isModelCode(token: string): boolean {
  return /^(?:[A-Za-z]{1,6}[-]?\d+(?:\.\d+)?[A-Za-z]?|\d+(?:\.\d+)?[A-Za-z]{1,4})$/.test(token);
}

function isCapitalizedWord(token: string): boolean {
  return /^[A-Z][A-Za-z0-9'.-]{1,}$/.test(token);
}

function isGenericToken(token: string): boolean {
  const lower = token.toLowerCase().replace(/[’`ʻ]/g, "'");
  return UZ_GENERIC_WORDS.has(lower) || GENERIC_ACRONYMS.has(token);
}

export function draftVideoPath(draftId: string): string {
  if (!/^[0-9a-f-]{36}$/i.test(draftId)) {
    throw new BadRequestException('Invalid draft ID');
  }
  return resolve(DRAFT_VIDEOS_DIR, `${draftId}.mp4`);
}

function resolvePublicMediaUrl(raw: string, baseUrl: string): string | null {
  try {
    const resolved = new URL(raw.trim(), baseUrl).href;
    const safe = publicUrl(resolved, true);
    return safe.href;
  } catch {
    return null;
  }
}

function parseMetaContent(html: string, propOrName: string): string[] {
  const escaped = propOrName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const results: string[] = [];
  const re1 = new RegExp(
    `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']+)["']`,
    'gi',
  );
  const re2 = new RegExp(
    `<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${escaped}["']`,
    'gi',
  );
  for (const re of [re1, re2]) {
    let m: RegExpExecArray | null;
    while ((m = re.exec(html)) !== null) {
      if (m[1]?.trim()) results.push(m[1].trim());
    }
  }
  return results;
}

/**
 * Priority 1: Extract direct MP4 / og:video / twitter:player:stream URLs from article HTML.
 */
export function extractRealVideoFromHtml(html: string, baseUrl: string): string[] {
  if (!html) return [];
  const rawUrls: string[] = [
    ...parseMetaContent(html, 'og:video:secure_url'),
    ...parseMetaContent(html, 'og:video'),
    ...parseMetaContent(html, 'og:video:url'),
    ...parseMetaContent(html, 'twitter:player:stream'),
  ];
  const videoTagRe = /<(?:video|source)[^>]+src=["']([^"']+\.mp4(?:[?#][^"']*)?)["']/gi;
  let m: RegExpExecArray | null;
  while ((m = videoTagRe.exec(html)) !== null) {
    if (m[1]) rawUrls.push(m[1]);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of rawUrls) {
    const safe = resolvePublicMediaUrl(raw, baseUrl);
    if (!safe || seen.has(safe)) continue;
    seen.add(safe);
    out.push(safe);
  }
  return out;
}

/**
 * Priority 2: Extract high-res og:image / twitter:image / primary article images,
 * skipping tiny icons, favicons, SVGs, and < 400px hints.
 */
export function extractRealImagesFromHtml(html: string, baseUrl: string): string[] {
  if (!html) return [];
  const rawUrls: string[] = [
    ...parseMetaContent(html, 'og:image:secure_url'),
    ...parseMetaContent(html, 'og:image'),
    ...parseMetaContent(html, 'twitter:image'),
    ...parseMetaContent(html, 'twitter:image:src'),
  ];
  const imgTagRe = /<img\b([^>]+)>/gi;
  let m: RegExpExecArray | null;
  while ((m = imgTagRe.exec(html)) !== null) {
    const attrs = m[1];
    const srcMatch = attrs.match(/\bsrc=["']([^"']+)["']/i);
    if (!srcMatch?.[1]) continue;
    const wMatch = attrs.match(/\bwidth=["']?(\d+)/i);
    if (wMatch && Number(wMatch[1]) < 400) continue;
    const hMatch = attrs.match(/\bheight=["']?(\d+)/i);
    if (hMatch && Number(hMatch[1]) < 250) continue;
    rawUrls.push(srcMatch[1]);
  }
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of rawUrls) {
    if (!raw || raw.startsWith('data:') || SKIP_IMAGE_RE.test(raw)) continue;
    const dimMatch = raw.match(/[/_-](\d{2,3})x(\d{2,3})(?:[._/?-]|$)/);
    if (dimMatch && Math.max(Number(dimMatch[1]), Number(dimMatch[2])) < 400) continue;
    const safe = resolvePublicMediaUrl(raw, baseUrl);
    if (!safe || seen.has(safe)) continue;
    seen.add(safe);
    out.push(safe);
  }
  return out;
}

/**
 * Extract concrete proper nouns / English tech, product, person, or club entities
 * from a draft title + body. Never returns raw generic Uzbek sentences.
 */
export function extractSearchEntities(query: string): string[] {
  const plain = stripHtmlTags(query)
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/#[\p{L}\p{N}_]+/gu, ' ')
    .replace(/@[a-zA-Z][a-zA-Z0-9_]{2,31}/g, ' ')
    .trim();
  if (!plain) return [];

  const entities: string[] = [];
  const seen = new Set<string>();
  const addEntity = (raw: string) => {
    const cleaned = raw.replace(/^[^A-Za-z0-9]+|[^A-Za-z0-9+]+$/g, '').replace(/\s+/g, ' ').trim();
    if (cleaned.length < 2) return;
    const key = cleaned.toLowerCase();
    if (seen.has(key) || UZ_GENERIC_WORDS.has(key) || GENERIC_ACRONYMS.has(cleaned)) return;
    seen.add(key);
    entities.push(cleaned.slice(0, 80));
  };

  const segments = plain.split(/[\n.!?;:—–|]+/u);
  for (const segment of segments) {
    const rawTokens = segment
      .replace(/[^\p{L}\p{N}\s'’`ʻ.-]/gu, ' ')
      .split(/\s+/)
      .filter(Boolean);

    let i = 0;
    while (i < rawTokens.length) {
      const token = stripUzbekSuffix(rawTokens[i]);
      const atSentenceStart = i === 0;
      const lower = token.toLowerCase().replace(/[’`ʻ]/g, "'");

      if (!token || isGenericToken(token)) {
        i += 1;
        continue;
      }

      const startsEntity =
        isCamelOrMixedCase(token) ||
        isAllCapsEntity(token) ||
        KNOWN_SINGLE_ENTITIES.has(lower) ||
        isCapitalizedWord(token);

      if (!startsEntity) {
        i += 1;
        continue;
      }

      const phrase: string[] = [token];
      let j = i + 1;
      while (j < rawTokens.length && phrase.length < 4) {
        const next = stripUzbekSuffix(rawTokens[j]);
        if (!next || isGenericToken(next)) break;
        const canMergeAllCaps = isAllCapsEntity(token) && isAllCapsEntity(next);
        if (
          (!isAllCapsEntity(next) && (isCapitalizedWord(next) || isCamelOrMixedCase(next))) ||
          canMergeAllCaps ||
          isModelCode(next)
        ) {
          phrase.push(next);
          j += 1;
        } else {
          break;
        }
      }

      const isMultiWord = phrase.length >= 2;
      const isStrongSingle =
        isCamelOrMixedCase(token) ||
        isAllCapsEntity(token) ||
        KNOWN_SINGLE_ENTITIES.has(lower) ||
        isModelCode(token) ||
        (!atSentenceStart && isCapitalizedWord(token));

      if (isMultiWord || isStrongSingle) {
        addEntity(phrase.join(' '));
      }
      i = j;
    }
  }

  if (entities.length > 0) return entities.slice(0, 3);

  for (const [pattern, englishPhrase] of UZ_TO_EN_TOPIC_PHRASES) {
    if (pattern.test(plain)) return [englishPhrase];
  }

  return [];
}

const OFF_TOPIC_STOCK_TAGS = new Set([
  'clouds', 'cloud', 'sky', 'mountain', 'mountains', 'forest', 'trees', 'tree', 'nature',
  'landscape', 'ocean', 'sea', 'beach', 'sunset', 'sunrise', 'flowers', 'flower', 'grass',
  'river', 'lake', 'waterfall', 'office', 'desk', 'meeting', 'handshake', 'paperwork',
]);

const BANNED_STOCK_TAG_PHRASES = [
  'green screen', 'greenscreen', 'chroma key', 'chromakey', 'chroma',
  'subscribe', 'like button', 'overlay', 'template', 'lower third',
  'workout', 'fitness', 'yoga', 'aerobics',
  'ruin', 'ruins', 'abandoned', 'wedding', 'gift', 'card', 'greeting', 'birthday',
  'flower', 'flowers', 'nature', 'forest', 'beach',
  'cat', 'dog', 'pet', 'animal', 'kitten', 'puppy', 'bird', 'horse', 'fish',
  'wine', 'bar', 'restaurant', 'drink', 'candle', 'glass', 'dinner', 'food', 'coffee', 'cafe', 'cocktail', 'table',
] as const;

function tokenizeTagWords(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

const STOCK_VIDEO_JARGON = new Set([
  'vertical', 'portrait', 'horizontal', 'cinematic', 'photorealistic', 'realistic', 'editorial',
  'shot', 'shots', 'camera', 'lens', 'focus', 'shallow', 'depth', 'field', 'dolly', 'pan', 'zoom',
  'close', 'closeup', 'close-up', 'wide', 'wide-shot', 'medium', 'medium-shot', 'angle', 'frame', 'framing', 'lighting', 'light', 'glow',
  'text', 'logo', 'logos', 'watermark', 'no', 'without', 'zero', 'authentic', 'documentary',
  'film', 'grain', 'scene', 'beat', 'clip', 'seconds', 'sec', '8s', '9:16', '16:9', '4k', 'hd',
  'slow', 'motion', 'fast', 'cut', 'transition', 'smooth', 'dynamic', 'natural', 'ambient',
  'mood', 'tone', 'style', 'look', 'visual', 'anchor', 'clean', 'crisp', 'modern', 'high',
  'resolution', 'with', 'from', 'into', 'over', 'onto', 'under', 'near', 'that', 'this', 'their',
  'there', 'while', 'where', 'showing', 'depicting', 'featuring', 'capturing',
]);

/**
 * Extract a clean 2–4 word English stock-video query from a Flow scene prompt or title.
 */
export function extractStockVideoQuery(sceneText: string, fallbackTopic = ''): string {
  const cleaned = stripHtmlTags(sceneText)
    .replace(/https?:\/\/\S+/gi, ' ')
    .replace(/[^A-Za-z\s-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = cleaned
    .split(' ')
    .map((w) => w.toLowerCase().replace(/^-+|-+$/g, ''))
    .filter((w) => w.length >= 3 && !STOCK_VIDEO_JARGON.has(w) && !UZ_GENERIC_WORDS.has(w));
  const unique: string[] = [];
  for (const w of words) {
    if (!unique.includes(w)) unique.push(w);
    if (unique.length >= 3) break;
  }
  if (unique.length >= 2) return unique.join(' ');
  const subject = extractSearchSubject(`${sceneText}\n${fallbackTopic}`);
  if (subject) {
    const subWords = subject
      .replace(/[^A-Za-z\s]/g, ' ')
      .trim()
      .split(/\s+/)
      .filter((w) => w.length >= 2)
      .slice(0, 3);
    if (subWords.length) return subWords.join(' ').toLowerCase();
  }
  return 'developer coding dark';
}

/**
 * Extract the main real-world entity/subject (person, club, brand, device, place)
 * from a draft title/body for Wikipedia / Wikimedia / Openverse / Pexels real photo search.
 */
export function extractSearchSubject(query: string): string {
  return extractSearchEntities(query)[0] ?? '';
}

export function isValidMp4Buffer(buffer: Buffer): boolean {
  if (buffer.length < 12) return false;
  return buffer.subarray(4, 8).toString('ascii') === 'ftyp';
}

@Injectable()
export class RealMediaService {
  private readonly logger = new Logger(RealMediaService.name);

  constructor(
    private readonly db: DatabaseService,
    @Optional() private readonly polish?: ImagePolishService,
  ) {}

  async searchRealMedia(input: RealMediaSearchInput): Promise<RealMediaCandidate[]> {
    const mediaType = input.mediaType ?? 'all';
    const candidates: RealMediaCandidate[] = [];
    const seen = new Set<string>();
    const push = (item: RealMediaCandidate) => {
      if (seen.has(item.url)) return;
      if (mediaType !== 'all' && item.mediaType !== mediaType) return;
      seen.add(item.url);
      candidates.push(item);
    };

    // Priority 1 & 2: Inspect sourceUrls for Real Video -> Real Article Photo
    const urls = (input.sourceUrls ?? [])
      .filter((u): u is string => typeof u === 'string' && u.trim().length > 0)
      .slice(0, 3);

    for (const rawUrl of urls) {
      let safeHref: string;
      try {
        safeHref = publicUrl(rawUrl, true).href;
      } catch {
        continue;
      }

      if (/\.mp4(?:[?#]|$)/i.test(safeHref)) {
        const valid = await this.verifyMp4Header(safeHref);
        if (valid) {
          push({
            url: safeHref,
            previewUrl: safeHref,
            mediaType: 'video',
            sourceBadge: 'Yangilik videosi',
          });
        }
        continue;
      }

      const html = await this.fetchHtmlSafe(safeHref);
      if (!html) continue;

      if (mediaType === 'all' || mediaType === 'video') {
        const videoUrls = extractRealVideoFromHtml(html, safeHref).slice(0, 2);
        for (const vUrl of videoUrls) {
          if (await this.verifyMp4Header(vUrl)) {
            push({
              url: vUrl,
              previewUrl: vUrl,
              mediaType: 'video',
              sourceBadge: 'Yangilik videosi',
            });
          }
        }
      }

      if (mediaType === 'all' || mediaType === 'photo') {
        const imageUrls = extractRealImagesFromHtml(html, safeHref).slice(0, 3);
        for (const imgUrl of imageUrls) {
          push({
            url: imgUrl,
            previewUrl: imgUrl,
            mediaType: 'photo',
            sourceBadge: 'Maqola rasmi',
          });
        }
      }
    }

    // Priority 3: Real Subject Photo in strict order:
    // (b) Wikipedia REST/PageImages -> (c) Wikimedia Commons -> (d) Openverse -> (e) optional Pexels
    const subject = extractSearchSubject(input.query ?? '');
    if (subject && candidates.length < 6) {
      const [wikiItems, commonsItems, openverseItems, pixabayItems, pexelsItems] = await Promise.all([
        mediaType === 'video' ? Promise.resolve([]) : this.searchWikipedia(subject),
        mediaType === 'video' ? Promise.resolve([]) : this.searchWikimediaCommons(subject),
        mediaType === 'video' ? Promise.resolve([]) : this.searchOpenverse(subject),
        mediaType === 'video' ? Promise.resolve([]) : this.searchPixabayPhotos(subject),
        this.searchPexels(subject, mediaType),
      ]);
      for (const item of [...wikiItems, ...commonsItems, ...openverseItems, ...pixabayItems, ...pexelsItems]) {
        push(item);
        if (candidates.length >= 6) break;
      }
    }

    return candidates.slice(0, 6);
  }

  async attachRealMedia(
    draftId: string,
    input: { url: string; mediaType: RealMediaType; sourceLabel?: string },
  ) {
    const draft = await this.db.contentDraft.findUnique({
      where: { id: draftId },
      select: { id: true, revision: true, copyRevision: true, platform: true },
    });
    if (!draft) throw new NotFoundException('Draft not found');

    let safeUrl: string;
    try {
      safeUrl = publicUrl(input.url, true).href;
    } catch {
      throw new BadRequestException('Yaroqli ommaviy HTTPS media manzilini yuboring.');
    }

    const limit = input.mediaType === 'video' ? TELEGRAM_MAX_VIDEO_BYTES : MAX_PHOTO_BYTES;
    const response = await fetch(safeUrl, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AI-OS-RealMedia/1.0)' },
      signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
    }).catch(() => {
      throw new ServiceUnavailableException('Media faylini yuklab bo‘lmadi.');
    });
    if (!response.ok) {
      throw new ServiceUnavailableException(`Media manzili javob bermadi (HTTP ${response.status}).`);
    }
    const contentLength = Number(response.headers.get('content-length') ?? 0);
    if (contentLength > limit) {
      throw new BadRequestException(
        input.mediaType === 'video'
          ? 'Video hajmi 45 MB dan oshmasligi kerak.'
          : 'Rasm hajmi 10 MB dan oshmasligi kerak.',
      );
    }
    const buffer = Buffer.from(await response.arrayBuffer());
    if (!buffer.length || buffer.length > limit) {
      throw new BadRequestException('Media fayli bo‘sh yoki hajmi cheklovdan katta.');
    }

    return this.persistDraftMedia(draft, buffer, input.mediaType, safeUrl, input.sourceLabel);
  }

  async attachUploadedMedia(
    draftId: string,
    file: { buffer: Buffer; mimetype: string; originalname: string },
  ) {
    const draft = await this.db.contentDraft.findUnique({
      where: { id: draftId },
      select: { id: true, revision: true, copyRevision: true, platform: true },
    });
    if (!draft) throw new NotFoundException('Draft not found');

    const isVideo =
      file.mimetype === 'video/mp4' || /\.mp4$/i.test(file.originalname || '');
    const mediaType: RealMediaType = isVideo ? 'video' : 'photo';
    const limit = isVideo ? TELEGRAM_MAX_VIDEO_BYTES : MAX_PHOTO_BYTES;
    if (!file.buffer?.length || file.buffer.length > limit) {
      throw new BadRequestException(
        isVideo ? 'Video 45 MB dan kichik MP4 bo‘lishi kerak.' : 'Rasm 10 MB dan kichik PNG/JPG/WebP bo‘lishi kerak.',
      );
    }
    return this.persistDraftMedia(
      draft,
      file.buffer,
      mediaType,
      undefined,
      `Yuklangan ${isVideo ? 'video' : 'rasm'} (${file.originalname.slice(0, 60)})`,
    );
  }

  async getDraftVideoPath(draftId: string): Promise<string> {
    const filePath = draftVideoPath(draftId);
    const info = await lstat(filePath).catch(() => null);
    if (!info?.isFile() || info.isSymbolicLink() || info.size === 0) {
      throw new NotFoundException('Draft videosi topilmadi.');
    }
    return filePath;
  }

  private async persistDraftMedia(
    draft: { id: string; revision: number; copyRevision: number; platform: string | null },
    buffer: Buffer,
    mediaType: RealMediaType,
    sourceUrl?: string,
    sourceLabel?: string,
  ) {
    const label = sourceLabel?.trim() || (mediaType === 'video' ? 'Real video' : 'Real rasm');

    if (mediaType === 'video') {
      if (!isValidMp4Buffer(buffer)) {
        throw new BadRequestException('Faqat haqiqiy MP4 video fayllari qabul qilinadi.');
      }
      await mkdir(DRAFT_VIDEOS_DIR, { recursive: true, mode: 0o700 });
      const videoFile = draftVideoPath(draft.id);
      await writeFile(videoFile, buffer, { mode: 0o600 });

      const reqId = `real-video:${randomUUID()}`;
      const asset = await this.db.draftImageAsset.create({
        data: {
          draftId: draft.id,
          requestId: reqId,
          requestFingerprint: reqId,
          kind: sourceUrl ? 'SOURCE' : 'UPLOAD',
          status: 'READY',
          draftRevision: draft.revision,
          provider: 'real-video',
          width: 0,
          height: 0,
          sourceUrl: sourceUrl ?? null,
          detail: `Real video · ${label}`,
          appliedRevision: draft.revision + 1,
        },
      });
      await this.db.contentDraft.update({
        where: { id: draft.id },
        data: {
          activeImageId: asset.id,
          publishingTextOnly: false,
          revision: { increment: 1 },
        },
      });
      return {
        ...asset,
        mediaType: 'video' as const,
        videoUrl: `/api/creative/drafts/${draft.id}/video`,
      };
    }

    // Automatic Pro-Edit ('clean' mode: 4:5 1080x1350 smart crop + subtle Lightroom-style grade)
    const polished = this.polish
      ? await this.polish.polish(buffer, { mode: 'clean', aspect: '4:5' })
      : await polishPhotoBuffer(buffer, { mode: 'clean', aspect: '4:5' });

    // Persist untouched original photo so instant 'Toza kadr' <-> 'Jurnal kartasi' toggling never double-grades.
    if (this.polish) {
      await this.polish.saveOriginalPhoto(draft.id, buffer).catch(() => undefined);
    }

    // Clean up any prior attached video so photo becomes the active media
    await rm(draftVideoPath(draft.id), { force: true }).catch(() => undefined);

    const reqId = `real-photo:${randomUUID()}`;
    const asset = await this.db.draftImageAsset.create({
      data: {
        draftId: draft.id,
        requestId: reqId,
        requestFingerprint: reqId,
        kind: sourceUrl ? 'SOURCE' : 'UPLOAD',
        status: 'READY',
        draftRevision: draft.revision,
        provider: 'real-photo',
        width: polished.width,
        height: polished.height,
        bytes: new Uint8Array(polished.buffer),
        sourceUrl: sourceUrl ?? null,
        detail: `${label} · Pro-Edit`,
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
      mediaType: 'photo' as const,
    };
  }

  private async verifyMp4Header(url: string): Promise<boolean> {
    try {
      const res = await fetch(url, {
        method: 'HEAD',
        headers: { 'User-Agent': 'Mozilla/5.0 (compatible; AI-OS-RealMedia/1.0)' },
        signal: AbortSignal.timeout(6_000),
      });
      if (!res.ok) return false;
      const type = (res.headers.get('content-type') ?? '').toLowerCase();
      const len = Number(res.headers.get('content-length') ?? 0);
      if (len > TELEGRAM_MAX_VIDEO_BYTES) return false;
      return type.includes('video/mp4') || (!type && /\.mp4(?:[?#]|$)/i.test(url));
    } catch {
      return false;
    }
  }

  private async fetchHtmlSafe(url: string): Promise<string | null> {
    try {
      const res = await fetch(url, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; AI-OS-RealMedia/1.0)',
          Accept: 'text/html,application/xhtml+xml',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) return null;
      const type = (res.headers.get('content-type') ?? '').toLowerCase();
      if (type && !type.includes('text/html') && !type.includes('application/xhtml')) return null;
      const text = await res.text();
      return text.slice(0, 250_000);
    } catch {
      return null;
    }
  }

  private async searchWikipedia(subject: string): Promise<RealMediaCandidate[]> {
    const out: RealMediaCandidate[] = [];
    const seen = new Set<string>();
    const headers = { 'User-Agent': 'AI-OS-RealMedia/1.0 (https://github.com/ai-os)' };

    // (b1) Wikipedia REST Page Summary API for direct entity match
    try {
      const restUrl = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(subject.replace(/\s+/g, '_'))}`;
      const res = await fetch(restUrl, {
        headers,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          title?: string;
          originalimage?: { source?: string; width?: number; height?: number };
          thumbnail?: { source?: string; width?: number; height?: number };
        };
        const img = json.originalimage ?? json.thumbnail;
        const src = img?.source;
        if (
          src &&
          !SKIP_IMAGE_RE.test(src) &&
          (img?.width ?? 0) >= 400 &&
          (img?.height ?? 0) >= 250
        ) {
          seen.add(src);
          out.push({
            url: src,
            previewUrl: json.thumbnail?.source ?? src,
            mediaType: 'photo',
            sourceBadge: 'Wikimedia',
            title: json.title,
            width: img?.width,
            height: img?.height,
          });
        }
      }
    } catch {
      /* continue to Wikipedia PageImages search */
    }

    // (b2) Wikipedia PageImages search API
    try {
      const wikiUrl =
        'https://en.wikipedia.org/w/api.php?' +
        new URLSearchParams({
          action: 'query',
          generator: 'search',
          gsrsearch: subject,
          gsrlimit: '4',
          prop: 'pageimages',
          piprop: 'original|thumbnail',
          pithumbsize: '1200',
          format: 'json',
          origin: '*',
        }).toString();
      const res = await fetch(wikiUrl, {
        headers,
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          query?: {
            pages?: Record<
              string,
              {
                title?: string;
                original?: { source?: string; width?: number; height?: number };
                thumbnail?: { source?: string; width?: number; height?: number };
              }
            >;
          };
        };
        for (const page of Object.values(json.query?.pages ?? {})) {
          const img = page.thumbnail ?? page.original;
          const src = img?.source;
          if (!src || seen.has(src) || SKIP_IMAGE_RE.test(src)) continue;
          if ((img?.width ?? 0) < 400 || (img?.height ?? 0) < 250) continue;
          seen.add(src);
          out.push({
            url: src,
            previewUrl: page.thumbnail?.source ?? src,
            mediaType: 'photo',
            sourceBadge: 'Wikimedia',
            title: page.title,
            width: img?.width,
            height: img?.height,
          });
        }
      }
    } catch (error) {
      this.logger.warn(`Wikipedia search failed for "${subject}": ${String(error)}`);
    }
    return out.slice(0, 4);
  }

  private async searchWikimediaCommons(subject: string): Promise<RealMediaCandidate[]> {
    const out: RealMediaCandidate[] = [];
    try {
      const commonsUrl =
        'https://commons.wikimedia.org/w/api.php?' +
        new URLSearchParams({
          action: 'query',
          generator: 'search',
          gsrnamespace: '6',
          gsrsearch: subject,
          gsrlimit: '5',
          prop: 'imageinfo',
          iiprop: 'url|size|mime',
          iiurlwidth: '1280',
          format: 'json',
          origin: '*',
        }).toString();
      const res = await fetch(commonsUrl, {
        headers: { 'User-Agent': 'AI-OS-RealMedia/1.0 (https://github.com/ai-os)' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          query?: {
            pages?: Record<
              string,
              {
                title?: string;
                imageinfo?: Array<{
                  url?: string;
                  thumburl?: string;
                  width?: number;
                  height?: number;
                  thumbwidth?: number;
                  thumbheight?: number;
                  mime?: string;
                }>;
              }
            >;
          };
        };
        for (const page of Object.values(json.query?.pages ?? {})) {
          const info = page.imageinfo?.[0];
          if (!info) continue;
          if (info.mime && !['image/jpeg', 'image/png', 'image/webp'].includes(info.mime.toLowerCase())) {
            continue;
          }
          const src = info.thumburl ?? info.url;
          const width = info.thumbwidth ?? info.width ?? 0;
          const height = info.thumbheight ?? info.height ?? 0;
          if (!src || SKIP_IMAGE_RE.test(src) || width < 500 || height < 300) continue;
          out.push({
            url: src,
            previewUrl: info.thumburl ?? src,
            mediaType: 'photo',
            sourceBadge: 'Wikimedia',
            title: page.title?.replace(/^File:/i, ''),
            width,
            height,
          });
        }
      }
    } catch (error) {
      this.logger.warn(`Wikimedia Commons search failed for "${subject}": ${String(error)}`);
    }
    return out.slice(0, 4);
  }

  private async searchOpenverse(subject: string): Promise<RealMediaCandidate[]> {
    const out: RealMediaCandidate[] = [];
    try {
      const openverseUrl =
        'https://api.openverse.org/v1/images/?' +
        new URLSearchParams({
          q: subject,
          page_size: '6',
          mature: 'false',
        }).toString();
      const res = await fetch(openverseUrl, {
        headers: {
          'User-Agent': 'AI-OS-RealMedia/1.0 (https://github.com/ai-os)',
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (res.ok) {
        const json = (await res.json()) as {
          results?: Array<{
            title?: string;
            url?: string;
            thumbnail?: string;
            width?: number;
            height?: number;
            filetype?: string;
          }>;
        };
        for (const item of json.results ?? []) {
          const src = item.url?.trim();
          const filetype = (item.filetype ?? '').toLowerCase();
          if (!src || SKIP_IMAGE_RE.test(src)) continue;
          if (filetype && ['svg', 'gif', 'ico'].includes(filetype)) continue;
          if ((item.width ?? 0) < 500 || (item.height ?? 0) < 300) continue;
          let safeUrl: string;
          try {
            safeUrl = publicUrl(src, true).href;
          } catch {
            continue;
          }
          out.push({
            url: safeUrl,
            previewUrl: item.thumbnail ?? safeUrl,
            mediaType: 'photo',
            sourceBadge: 'Openverse',
            title: item.title,
            width: item.width,
            height: item.height,
          });
        }
      }
    } catch (error) {
      this.logger.warn(`Openverse search failed for "${subject}": ${String(error)}`);
    }
    return out.slice(0, 4);
  }

  private async searchPexels(
    subject: string,
    mediaType: 'all' | 'photo' | 'video',
  ): Promise<RealMediaCandidate[]> {
    const key = process.env.PEXELS_API_KEY?.trim();
    if (!key) return [];
    const out: RealMediaCandidate[] = [];
    const headers = { Authorization: key };

    if (mediaType === 'all' || mediaType === 'video') {
      try {
        const res = await fetch(
          `https://api.pexels.com/videos/search?query=${encodeURIComponent(subject)}&orientation=portrait&per_page=3`,
          { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
        );
        if (res.ok) {
          const data = (await res.json()) as {
            videos?: Array<{
              image?: string;
              video_files?: Array<{ link?: string; file_type?: string; width?: number; height?: number }>;
            }>;
          };
          for (const vid of data.videos ?? []) {
            const mp4 = vid.video_files?.find(
              (f) => f.file_type === 'video/mp4' && f.link && (f.width ?? 0) <= 1080,
            );
            if (mp4?.link) {
              out.push({
                url: mp4.link,
                previewUrl: vid.image ?? mp4.link,
                mediaType: 'video',
                sourceBadge: 'Pexels',
                width: mp4.width,
                height: mp4.height,
              });
            }
          }
        }
      } catch {
        /* ignore optional Pexels video failure */
      }
    }

    if (mediaType === 'all' || mediaType === 'photo') {
      try {
        const res = await fetch(
          `https://api.pexels.com/v1/search?query=${encodeURIComponent(subject)}&per_page=3`,
          { headers, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) },
        );
        if (res.ok) {
          const data = (await res.json()) as {
            photos?: Array<{
              alt?: string;
              width?: number;
              height?: number;
              src?: { large2x?: string; large?: string; medium?: string };
            }>;
          };
          for (const photo of data.photos ?? []) {
            const url = photo.src?.large2x ?? photo.src?.large;
            if (url) {
              out.push({
                url,
                previewUrl: photo.src?.medium ?? url,
                mediaType: 'photo',
                sourceBadge: 'Pexels',
                title: photo.alt,
                width: photo.width,
                height: photo.height,
              });
            }
          }
        }
      } catch {
        /* ignore optional Pexels photo failure */
      }
    }

    return out;
  }

  private async searchPixabayPhotos(subject: string): Promise<RealMediaCandidate[]> {
    const key = process.env.PIXABAY_API_KEY?.trim();
    if (!key) return [];
    const q = subject.trim();
    if (!q) return [];
    const url =
      'https://pixabay.com/api/?' +
      new URLSearchParams({
        key,
        q,
        image_type: 'photo',
        safesearch: 'true',
        per_page: '6',
      }).toString();
    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'AI-OS-RealMedia/1.0' },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as {
        hits?: Array<{
          tags?: string;
          largeImageURL?: string;
          webformatURL?: string;
          imageWidth?: number;
          imageHeight?: number;
        }>;
      };
      const out: RealMediaCandidate[] = [];
      for (const hit of data.hits ?? []) {
        const imgUrl = hit.largeImageURL ?? hit.webformatURL;
        if (!imgUrl || SKIP_IMAGE_RE.test(imgUrl)) continue;
        if ((hit.imageWidth ?? 0) < 600 || (hit.imageHeight ?? 0) < 400) continue;
        const tagsLower = (hit.tags ?? '').toLowerCase();
        if (
          BANNED_STOCK_TAG_PHRASES.some(
            (phrase) => tagsLower.includes(phrase) && !q.toLowerCase().includes(phrase),
          )
        ) {
          continue;
        }
        let safeUrl: string;
        try {
          safeUrl = publicUrl(imgUrl, true).href;
        } catch {
          continue;
        }
        out.push({
          url: safeUrl,
          previewUrl: hit.webformatURL ?? safeUrl,
          mediaType: 'photo',
          sourceBadge: 'Pixabay',
          title: hit.tags,
          width: hit.imageWidth,
          height: hit.imageHeight,
        });
        if (out.length >= 3) break;
      }
      return out;
    } catch {
      return [];
    }
  }

  /**
   * Search Pixabay Video API for real HD stock MP4 clips (requires PIXABAY_API_KEY),
   * scoring hits by tag overlap and rejecting off-topic filler unless present in query/Brand DNA.
   */
  async searchPixabayVideos(
    query: string,
    opts?: {
      perPage?: number;
      excludeIds?: ReadonlySet<string>;
      allowedWords?: ReadonlySet<string>;
    },
  ): Promise<PixabayVideoCandidate[]> {
    const key = process.env.PIXABAY_API_KEY?.trim();
    if (!key) return [];
    const q = query.trim();
    if (!q) return [];
    const perPage = Math.min(20, Math.max(3, opts?.perPage ?? 10));
    const url =
      'https://pixabay.com/api/videos/?' +
      new URLSearchParams({
        key,
        q,
        video_type: 'film',
        per_page: String(perPage),
        safesearch: 'true',
      }).toString();

    const queryWords = tokenizeTagWords(q).filter((w) => w.length >= 3);

    try {
      const res = await fetch(url, {
        headers: { 'User-Agent': 'AI-OS-RealMedia/1.0' },
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) return [];
      const data = (await res.json()) as {
        hits?: Array<{
          id?: number | string;
          tags?: string;
          duration?: number;
          videos?: {
            large?: { url?: string; width?: number; height?: number; thumbnail?: string };
            medium?: { url?: string; width?: number; height?: number; thumbnail?: string };
            small?: { url?: string; width?: number; height?: number; thumbnail?: string };
          };
        }>;
      };
      const scored: Array<{ score: number; candidate: PixabayVideoCandidate }> = [];
      for (const hit of data.hits ?? []) {
        const id = hit.id !== undefined ? String(hit.id) : '';
        if (!id || opts?.excludeIds?.has(id)) continue;
        const duration = Number(hit.duration ?? 0);
        if (duration < 4 || duration > 60) continue;

        const rawTagsLower = (hit.tags ?? '').toLowerCase();
        const queryLower = q.toLowerCase();
        const hasBannedTag = BANNED_STOCK_TAG_PHRASES.some((phrase) => {
          if (!rawTagsLower.includes(phrase)) return false;
          if (queryLower.includes(phrase)) return false;
          const phraseTokens = phrase.split(' ');
          return !phraseTokens.every((t) => opts?.allowedWords?.has(t));
        });
        if (hasBannedTag) continue;

        const tagWords = tokenizeTagWords(hit.tags ?? '');
        const overlap = queryWords.reduce((acc, qw) => {
          const matched = tagWords.some((tw) => tw === qw || tw.includes(qw) || qw.includes(tw));
          return acc + (matched ? 1 : 0);
        }, 0);
        const offTopicCount = tagWords.filter(
          (tw) =>
            OFF_TOPIC_STOCK_TAGS.has(tw) &&
            !queryWords.includes(tw) &&
            !opts?.allowedWords?.has(tw),
        ).length;

        // Reject off-topic filler (clouds/sky/nature/office desk) or zero tag overlap when tags exist.
        if (tagWords.length > 0 && overlap === 0) continue;
        if (offTopicCount > 0 && overlap < 2) continue;

        const variant =
          (hit.videos?.medium?.url ? hit.videos.medium : null) ??
          (hit.videos?.small?.url ? hit.videos.small : null) ??
          (hit.videos?.large?.url ? hit.videos.large : null);
        if (!variant?.url) continue;
        let safeUrl: string;
        try {
          safeUrl = publicUrl(variant.url, true).href;
        } catch {
          continue;
        }
        const durationBonus = duration >= 6 && duration <= 25 ? 2 : 0;
        scored.push({
          score: overlap * 10 - offTopicCount * 4 + durationBonus,
          candidate: {
            id,
            url: safeUrl,
            previewUrl: variant.thumbnail ?? safeUrl,
            duration,
            width: variant.width ?? 1280,
            height: variant.height ?? 720,
            tags: hit.tags ?? '',
          },
        });
      }
      scored.sort((a, b) => b.score - a.score);
      return scored.map((entry) => entry.candidate);
    } catch (error) {
      this.logger.warn(`Pixabay video search failed for "${q}": ${String(error)}`);
      return [];
    }
  }

  /**
   * Fetch N distinct, tag-relevant HD MP4 clips from Pixabay (supports 6 clips for 24s Reels),
   * using dynamic brandFallbackQueries derived from Brand DNA / topic (zero hardcoded niche).
   */
  async fetchDistinctPixabayClips(
    queries: string[],
    opts?: {
      count?: number;
      brandFallbackQueries?: string[];
      allowedWords?: ReadonlySet<string>;
      excludeIds?: ReadonlySet<string>;
    } | string[],
  ): Promise<PixabayVideoCandidate[]> {
    const normalizedOpts = Array.isArray(opts)
      ? { count: queries.length, brandFallbackQueries: opts }
      : (opts ?? {});
    const targetCount = Math.max(1, normalizedOpts.count ?? queries.length);
    const fallbacks = (normalizedOpts.brandFallbackQueries ?? [])
      .map((q) => q.trim())
      .filter(Boolean);
    const allowedWords = new Set<string>(normalizedOpts.allowedWords ?? []);
    for (const q of [...queries, ...fallbacks]) {
      for (const w of tokenizeTagWords(q)) allowedWords.add(w);
    }

    const usedIds = new Set<string>(normalizedOpts.excludeIds ?? []);
    const chosen: PixabayVideoCandidate[] = [];

    for (let i = 0; i < targetCount; i += 1) {
      const primary = queries[i % Math.max(1, queries.length)]?.trim() ?? '';
      const firstWord = primary.split(/\s+/)[0] ?? '';
      const secondWord = primary.split(/\s+/)[1] ?? '';
      const attemptQueries = [
        primary,
        secondWord ? `${firstWord} ${secondWord}` : '',
        firstWord.length >= 3 ? firstWord : '',
        ...(fallbacks.length ? [fallbacks[i % fallbacks.length], ...fallbacks] : []),
      ].filter((q, idx, arr): q is string => Boolean(q) && arr.indexOf(q) === idx);

      let picked: PixabayVideoCandidate | null = null;
      for (const q of attemptQueries) {
        const hits = await this.searchPixabayVideos(q, {
          perPage: 10,
          excludeIds: usedIds,
          allowedWords,
        });
        const best =
          hits.find((h) => h.duration >= 6 && h.duration <= 25) ??
          hits.find((h) => h.duration >= 4 && h.duration <= 60) ??
          hits[0] ??
          null;
        if (best) {
          picked = best;
          break;
        }
      }
      if (picked) {
        usedIds.add(picked.id);
        chosen.push(picked);
      }
    }

    return chosen;
  }
}
