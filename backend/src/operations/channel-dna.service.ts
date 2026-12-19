import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { Prisma } from '../generated/prisma/client';
import {
  extractTelegramPublicUsername,
  parseTelegramPublicChannelProfile,
} from '../intelligence/telegram-public-metrics';
import { ModelRouterService } from '../model-router/model-router.service';

export interface ScannedBrandDna {
  niche: string;
  audience: string;
  primaryLanguage: 'uz' | 'en' | 'ru';
  toneOfVoice: string;
  writingStyleRules: string;
  visualStyle: string;
  contentPillars: string[];
  defaultHashtags: string[];
}

export interface ChannelScanResult {
  brand: {
    id: string;
    name: string;
    audience: string;
    tone: string;
    language: string;
    keywords: string[];
    rules: string;
    revision: number;
  };
  channel: {
    username: string;
    title: string | null;
    bio: string | null;
    subscribers: number | null;
    postsAnalyzed: number;
  };
  dna: ScannedBrandDna;
  model: string;
}

const FETCH_TIMEOUT_MS = 12_000;

function normalizeHashtag(raw: string): string | null {
  const cleaned = raw
    .trim()
    .replace(/^#+/, '')
    .replace(/[^\p{L}\p{N}_]/gu, '')
    .toLowerCase();
  return cleaned.length >= 2 ? `#${cleaned}` : null;
}

function parseDnaJson(rawText: string): ScannedBrandDna {
  const stripped = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();
  const parsed = JSON.parse(stripped) as Record<string, unknown>;

  const str = (key: string, fallback: string, max = 500) => {
    const val = parsed[key];
    return typeof val === 'string' && val.trim() ? val.trim().slice(0, max) : fallback;
  };
  const list = (key: string, maxItems: number) => {
    const val = parsed[key];
    if (!Array.isArray(val)) return [];
    return val
      .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
      .map((item) => item.trim())
      .slice(0, maxItems);
  };

  const rawLang = typeof parsed.primaryLanguage === 'string' ? parsed.primaryLanguage.toLowerCase().trim() : 'uz';
  const primaryLanguage: 'uz' | 'en' | 'ru' =
    rawLang.startsWith('en') ? 'en' : rawLang.startsWith('ru') ? 'ru' : 'uz';

  const pillars = list('contentPillars', 8);
  const hashtags = list('defaultHashtags', 8)
    .map(normalizeHashtag)
    .filter((tag): tag is string => Boolean(tag))
    .slice(0, 5);

  return {
    niche: str('niche', 'Editorial channel', 180),
    audience: str('audience', 'Channel subscribers and readers', 400),
    primaryLanguage,
    toneOfVoice: str('toneOfVoice', 'Clear, modern, engaging', 300),
    writingStyleRules: str('writingStyleRules', 'Concise paragraphs, clear hook, light formatting.', 600),
    visualStyle: str('visualStyle', 'Clean high-contrast editorial visuals matching the channel niche, zero text inside images.', 400),
    contentPillars: pillars.length ? pillars : ['Yangiliklar', 'Tahlil', 'Maslahatlar'],
    defaultHashtags: hashtags.length ? hashtags : ['#reels', '#uzbekistan'],
  };
}

@Injectable()
export class ChannelDnaService {
  private readonly logger = new Logger(ChannelDnaService.name);

  constructor(
    private readonly db: DatabaseService,
    private readonly router: ModelRouterService,
  ) {}

  async scanChannel(brandId: string, telegramUsername?: string): Promise<ChannelScanResult> {
    const brand = await this.db.brandProfile.findUnique({ where: { id: brandId } });
    if (!brand) throw new NotFoundException('Brand unavailable');

    const existingPriorities =
      brand.researchPriorities &&
      typeof brand.researchPriorities === 'object' &&
      !Array.isArray(brand.researchPriorities)
        ? (brand.researchPriorities as Record<string, unknown>)
        : {};

    let username = extractTelegramPublicUsername(telegramUsername);
    if (!username && typeof existingPriorities.telegramHandle === 'string') {
      username = extractTelegramPublicUsername(existingPriorities.telegramHandle);
    }
    if (!username && this.db.integrationTarget?.findFirst) {
      const target = await this.db.integrationTarget.findFirst({
        where: { platform: 'telegram' },
        select: { targetId: true },
      });
      username = extractTelegramPublicUsername(target?.targetId);
    }
    if (!username) {
      throw new BadRequestException(
        'Ommaviy Telegram kanal @username kiriting (masalan: @futbol_uz).',
      );
    }

    let html: string;
    try {
      const response = await fetch(`https://t.me/s/${encodeURIComponent(username)}`, {
        headers: {
          'User-Agent': 'Mozilla/5.0 (compatible; AI-OS-ChannelScanner/1.0)',
          Accept: 'text/html,application/xhtml+xml',
        },
        signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      });
      if (!response.ok) {
        throw new ServiceUnavailableException(
          `t.me/s/${username} sahifasini o‘qib bo‘lmadi (HTTP ${response.status}).`,
        );
      }
      html = await response.text();
    } catch (error) {
      if (error instanceof ServiceUnavailableException) throw error;
      this.logger.warn(`Channel DNA fetch failed for @${username}: ${String(error)}`);
      throw new ServiceUnavailableException(
        `https://t.me/s/${username} sahifasiga ulanib bo‘lmadi. Kanal ommaviy ekanini tekshiring.`,
      );
    }

    const profile = parseTelegramPublicChannelProfile(html, username);
    if (!profile.posts.length && !profile.title && !profile.bio) {
      throw new BadRequestException(
        `@${username} ommaviy kanali yoki postlari topilmadi.`,
      );
    }

    const systemPrompt =
      'You are a Brand DNA strategist. Analyze the supplied public Telegram channel metadata and real posts, and extract an accurate, domain-specific Brand DNA JSON object. ' +
      'Never invent unrelated topics (for example, do not assume IT/tech if the channel is about football, cooking, finance, or lifestyle). ' +
      'Return ONLY raw valid JSON with these exact keys: ' +
      'niche (string), audience (string), primaryLanguage ("uz" | "en" | "ru"), toneOfVoice (string), ' +
      'writingStyleRules (string summarizing observed emoji, HTML formatting, length, and CTA patterns), ' +
      'visualStyle (string describing ideal photographic/editorial FLUX.1 image & Reel art direction for this niche, with zero embedded text), ' +
      'contentPillars (array of 5 to 8 concise topic strings), defaultHashtags (array of 5 niche hashtags prefixed with #).';

    const userPayload = JSON.stringify({
      channel: `@${username}`,
      title: profile.title,
      bio: profile.bio,
      subscribers: profile.subscribers,
      recentPosts: profile.posts.slice(-25),
    });

    const generation = await this.router.generate({
      preference: 'auto',
      maxOutputTokens: 1200,
      jsonOutput: true,
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: userPayload },
      ],
    });

    if (generation.status !== 'success' || !generation.text) {
      throw new ServiceUnavailableException(
        'AI model hozircha band yoki kvota tugagan. Birozdan so‘ng qayta urinib ko‘ring.',
      );
    }

    let dna: ScannedBrandDna;
    try {
      dna = parseDnaJson(generation.text);
    } catch (error) {
      this.logger.warn(`Channel DNA JSON parse failed for @${username}: ${String(error)}`);
      throw new ServiceUnavailableException('Kanal DNA tahlil javobini o‘qib bo‘lmadi.');
    }

    const nextPriorities: Record<string, unknown> = {
      ...existingPriorities,
      niche: dna.niche,
      visualStyle: dna.visualStyle,
      contentPillars: dna.contentPillars,
      defaultHashtags: dna.defaultHashtags,
      writingStyleRules: dna.writingStyleRules,
      telegramHandle: `@${username}`,
      channelTitle: profile.title,
      channelBio: profile.bio,
      subscribers: profile.subscribers,
      scannedAt: new Date().toISOString(),
    };

    const updatedBrand = await this.db.brandProfile.update({
      where: { id: brand.id },
      data: {
        audience: dna.audience,
        tone: dna.toneOfVoice,
        language: dna.primaryLanguage,
        keywords: dna.contentPillars,
        rules: dna.writingStyleRules,
        researchPriorities: nextPriorities as Prisma.InputJsonValue,
        revision: { increment: 1 },
      },
      select: {
        id: true,
        name: true,
        audience: true,
        tone: true,
        language: true,
        keywords: true,
        rules: true,
        revision: true,
      },
    });

    return {
      brand: updatedBrand,
      channel: {
        username: `@${username}`,
        title: profile.title,
        bio: profile.bio,
        subscribers: profile.subscribers,
        postsAnalyzed: profile.posts.length,
      },
      dna,
      model: generation.model,
    };
  }
}
