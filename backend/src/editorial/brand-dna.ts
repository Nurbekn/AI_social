import { normalizeChannelHandle } from '../publishing/telegram-html';

export interface BrandDnaContext {
  id?: string;
  name: string;
  niche: string;
  audience: string;
  tone: string;
  language: string;
  visualStyle: string;
  contentPillars: string[];
  defaultHashtags: string[];
  telegramHandle: string | null;
  instagramHandle: string | null;
  writingStyleRules: string;
}

export interface BrandProfileLike {
  id?: string;
  name?: string | null;
  audience?: string | null;
  tone?: string | null;
  language?: string | null;
  keywords?: string[] | null;
  rules?: string | null;
  researchPriorities?: unknown;
}

function cleanStringList(value: unknown, max = 12): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim())
    .slice(0, max);
}

function normalizeHashtag(raw: string): string | null {
  const cleaned = raw.trim().replace(/^#+/, '').replace(/[^\p{L}\p{N}_]/gu, '').toLowerCase();
  return cleaned.length >= 2 ? `#${cleaned}` : null;
}

export function extractBrandDna(brand?: BrandProfileLike | null): BrandDnaContext {
  const name = brand?.name?.trim() || 'AI OS';
  const priorities =
    brand?.researchPriorities && typeof brand.researchPriorities === 'object' && !Array.isArray(brand.researchPriorities)
      ? (brand.researchPriorities as Record<string, unknown>)
      : {};

  const keywords = cleanStringList(brand?.keywords, 12);
  const contentPillars = cleanStringList(priorities.contentPillars, 10);
  const pillars = contentPillars.length ? contentPillars : keywords;

  const rawHashtags = cleanStringList(priorities.defaultHashtags, 10)
    .map(normalizeHashtag)
    .filter((t): t is string => Boolean(t));
  const fallbackHashtags = pillars
    .slice(0, 5)
    .map(normalizeHashtag)
    .filter((t): t is string => Boolean(t));

  const niche =
    (typeof priorities.niche === 'string' && priorities.niche.trim()) ||
    (pillars.length ? pillars.slice(0, 4).join(', ') : 'general editorial content');

  const visualStyle =
    (typeof priorities.visualStyle === 'string' && priorities.visualStyle.trim()) ||
    `Modern high-contrast editorial visual style tailored to ${niche}, crisp studio lighting, zero text or watermarks inside the image`;

  const writingStyleRules =
    (typeof priorities.writingStyleRules === 'string' && priorities.writingStyleRules.trim()) ||
    brand?.rules?.trim() ||
    '';

  const telegramHandle = normalizeChannelHandle(
    typeof priorities.telegramHandle === 'string' ? priorities.telegramHandle : null,
  );
  const instagramHandle = normalizeChannelHandle(
    typeof priorities.instagramHandle === 'string' ? priorities.instagramHandle : null,
  );

  return {
    id: brand?.id,
    name,
    niche,
    audience: brand?.audience?.trim() || `${name} audience`,
    tone: brand?.tone?.trim() || 'modern, engaging, authentic',
    language: brand?.language?.trim() || 'uz',
    visualStyle,
    contentPillars: pillars,
    defaultHashtags: rawHashtags.length ? rawHashtags : fallbackHashtags,
    telegramHandle,
    instagramHandle,
    writingStyleRules,
  };
}

export function resolveBrandWatermark(dna?: BrandDnaContext | null, explicitHandle?: string | null): string | null {
  return (
    normalizeChannelHandle(explicitHandle) ??
    dna?.instagramHandle ??
    dna?.telegramHandle ??
    null
  );
}
