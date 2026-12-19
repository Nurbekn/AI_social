import type { ReelLanguage } from './flow-prompts';
import { BadRequestException, ForbiddenException, Injectable, Logger, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { access, constants, lstat, mkdir, rm, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { AudioService } from '../audio/audio.service';
import { reelOutputRoot, reelDownloadPath } from './finish';

const execFileAsync = promisify(execFile);
const VENV_EDGE_TTS = '/home/nurbek/venv/bin/edge-tts';

export async function synthesizeWithEdgeTts(
  text: string,
  outputPath: string,
  language: ReelLanguage = 'en',
): Promise<void> {
  const cleanText = text.replace(/\s+/g, ' ').trim();
  if (!cleanText) throw new Error('Empty text for Edge TTS');
  let binary = 'edge-tts';
  try {
    await access(VENV_EDGE_TTS, constants.X_OK);
    binary = VENV_EDGE_TTS;
  } catch {
    binary = 'edge-tts';
  }
  const voice = language === 'uz' ? 'uz-UZ-SardorNeural' : 'en-US-AndrewMultilingualNeural';
  const tmpTxtPath = `${outputPath}.${randomUUID()}.txt`;
  await writeFile(tmpTxtPath, cleanText, { encoding: 'utf8', mode: 0o600 });
  const args = [
    '--voice',
    voice,
    ...(language === 'en' ? ['--rate=+4%'] : []),
    '--file',
    tmpTxtPath,
    '--write-media',
    outputPath,
  ];
  try {
    await execFileAsync(binary, args, { timeout: 180_000, maxBuffer: 10 * 1024 * 1024 });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const stderr =
      error && typeof error === 'object' && 'stderr' in error && typeof error.stderr === 'string'
        ? error.stderr.replace(/\s+/g, ' ').trim().slice(0, 500)
        : '';
    throw new Error(stderr ? `${message} | stderr: ${stderr}` : message);
  } finally {
    await rm(tmpTxtPath, { force: true }).catch(() => undefined);
  }
  const stat = await lstat(outputPath).catch(() => null);
  if (!stat?.isFile() || stat.size === 0) {
    throw new Error('Edge TTS produced an empty audio file');
  }
}

export interface ElevenLabsVoice {
  voiceId: string;
  name: string;
  language: string;
  labels: Record<string, string>;
  isUzbek: boolean;
  category?: string;
  previewUrl?: string;
  preview_url?: string;
}

interface RawElevenLabsVoice {
  voice_id?: unknown;
  name?: unknown;
  category?: unknown;
  description?: unknown;
  labels?: unknown;
  verified_languages?: unknown;
  preview_url?: unknown;
}

const UZBEK_RE = /\buz\b|uzbek|o[\x27\u2018\u2019\x60]?zbek|\b(?:mirzaev|bekzod|sardor|jahongir)\b/i;
const MULTILINGUAL_RE = /multilingual/i;
const OWNER_CATEGORIES = new Set(['cloned', 'generated', 'professional']);

function normalizeLabels(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const entries = Object.entries(raw as Record<string, unknown>)
    .filter((pair): pair is [string, string] => typeof pair[1] === 'string' && Boolean(pair[1].trim()))
    .map(([key, value]) => [key, value.trim()]);
  return Object.fromEntries(entries);
}

function voiceRank(
  voice: { isUzbek: boolean; name: string; language: string; labels: Record<string, string>; category?: string; description?: string },
): number {
  if (voice.isUzbek) return 0;
  if (voice.category && OWNER_CATEGORIES.has(voice.category.toLowerCase())) return 1;
  const text = [voice.name, voice.language, voice.description ?? '', ...Object.values(voice.labels)].join(' ');
  if (MULTILINGUAL_RE.test(text)) return 2;
  return 3;
}

const ENGLISH_PREMADE = ['adam', 'bill', 'charlie', 'roger'];
const ENGLISH_VOICE_RE = /^(?:en(?:[-_][a-z]+)?|english)$/i;

export function sortElevenLabsVoices<T extends ElevenLabsVoice & { category?: string; description?: string }>(
  voices: readonly T[],
  preferredVoiceId?: string,
  language: ReelLanguage = 'uz',
): ElevenLabsVoice[] {
  const list = language === 'en'
    ? voices.filter(voice => voice.category?.toLowerCase() === 'premade' &&
      (ENGLISH_VOICE_RE.test(voice.labels.language || voice.language) ||
        (!voice.labels.language && !voice.isUzbek && ENGLISH_PREMADE.includes(voice.name.toLowerCase()))))
    : [...voices];
  return list
    .sort((a, b) => {
      const rank = (voice: T) => {
        const preferred = ENGLISH_PREMADE.indexOf(voice.name.toLowerCase());
        return preferred < 0 ? ENGLISH_PREMADE.length : preferred;
      };
      const rankDiff = language === 'en' ? rank(a) - rank(b) : voiceRank(a) - voiceRank(b);
      if (rankDiff !== 0) return rankDiff;
      if (preferredVoiceId) {
        const aPref = a.voiceId === preferredVoiceId ? 0 : 1;
        const bPref = b.voiceId === preferredVoiceId ? 0 : 1;
        if (aPref !== bPref) return aPref - bPref;
      }
      return a.name.localeCompare(b.name);
    })
    .map(({ voiceId, name, language, labels, isUzbek, previewUrl }) => ({
      voiceId,
      name,
      language,
      labels,
      isUzbek,
      ...(previewUrl ? { previewUrl, preview_url: previewUrl } : {}),
    }));
}

@Injectable()
export class ElevenLabsService {
  private readonly logger = new Logger(ElevenLabsService.name);
  private readonly previewUrlCache = new Map<string, { url: string; expiresAt: number }>();

  constructor(private readonly audio: AudioService) {}

  available() {
    return process.env.ENABLE_ELEVENLABS === 'true' && Boolean(process.env.ELEVENLABS_API_KEY?.trim());
  }

  defaultVoiceId() {
    return process.env.ELEVENLABS_VOICE_ID?.trim() || null;
  }

  async listVoices(language: ReelLanguage = 'uz'): Promise<ElevenLabsVoice[]> {
    const key = process.env.ELEVENLABS_API_KEY?.trim();
    if (!this.available() || !key) return [];
    let data: { voices?: RawElevenLabsVoice[] };
    try {
      const response = await fetch('https://api.elevenlabs.io/v1/voices', {
        method: 'GET',
        headers: { 'xi-api-key': key, Accept: 'application/json' },
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      data = (await response.json()) as { voices?: RawElevenLabsVoice[] };
    } catch {
      throw new ServiceUnavailableException('ElevenLabs ovozlar ro‘yxatini yuklab bo‘lmadi.');
    }
    const rawVoices = Array.isArray(data.voices) ? data.voices : [];
    const mapped = rawVoices.flatMap((item) => {
      const voiceId = typeof item.voice_id === 'string' ? item.voice_id.trim() : '';
      const name = typeof item.name === 'string' ? item.name.trim() : '';
      if (!voiceId || !name || !/^[a-zA-Z0-9_-]{1,80}$/.test(voiceId)) return [];
      const labels = normalizeLabels(item.labels);
      const category = typeof item.category === 'string' ? item.category.trim() : undefined;
      const description = typeof item.description === 'string' ? item.description.trim() : undefined;
      const verifiedLangs = Array.isArray(item.verified_languages)
        ? item.verified_languages
            .map((entry) => (entry && typeof entry === 'object' ? (entry as { language?: unknown }).language : undefined))
            .filter((lang): lang is string => typeof lang === 'string')
        : [];
      const language = labels.language || verifiedLangs[0] || labels.accent || '';
      const haystack = [name, language, description ?? '', ...Object.values(labels), ...verifiedLangs].join(' ');
      const isUzbek = UZBEK_RE.test(haystack);
      const rawPreview = typeof item.preview_url === 'string' ? item.preview_url.trim() : '';
      const previewUrl = /^https:\/\//i.test(rawPreview) ? rawPreview : undefined;
      if (previewUrl) {
        this.previewUrlCache.set(voiceId, { url: previewUrl, expiresAt: Date.now() + 15 * 60_000 });
      }
      return [{ voiceId, name, language, labels, isUzbek, category, description, previewUrl }];
    });
    return sortElevenLabsVoices(mapped, this.defaultVoiceId() ?? undefined, language);
  }

  async fetchVoicePreview(voiceId: string): Promise<Buffer> {
    const cleanId = typeof voiceId === 'string' ? voiceId.trim() : '';
    if (!/^[a-zA-Z0-9_-]{1,80}$/.test(cleanId)) {
      throw new BadRequestException('Ovoz identifikatori noto‘g‘ri.');
    }
    let cached = this.previewUrlCache.get(cleanId);
    if (!cached || cached.expiresAt <= Date.now()) {
      await this.listVoices('uz');
      cached = this.previewUrlCache.get(cleanId);
    }
    if (!cached?.url) {
      throw new NotFoundException('Ovoz namunasi topilmadi.');
    }
    let parsed: URL;
    try {
      parsed = new URL(cached.url);
    } catch {
      throw new NotFoundException('Ovoz namunasi manzili noto‘g‘ri.');
    }
    if (
      parsed.protocol !== 'https:' ||
      !(
        parsed.hostname === 'storage.googleapis.com' ||
        parsed.hostname === 'api.elevenlabs.io' ||
        parsed.hostname.endsWith('.elevenlabs.io')
      )
    ) {
      throw new BadRequestException('Ovoz namunasi manzili ruxsat etilmagan.');
    }
    try {
      const response = await fetch(parsed.toString(), {
        method: 'GET',
        headers: { Accept: 'audio/mpeg, audio/*' },
        redirect: 'error',
        signal: AbortSignal.timeout(15_000),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const bytes = Buffer.from(await response.arrayBuffer());
      if (!bytes.length || bytes.length > 5 * 1024 * 1024) {
        throw new Error('Invalid preview MP3 size');
      }
      return bytes;
    } catch {
      throw new ServiceUnavailableException('Ovoz namunasini yuklab bo‘lmadi.');
    }
  }

  async generate(text: string, voiceId?: string, language: ReelLanguage = 'uz') {
    const characterCount = text.length;
    if (!text.trim() || characterCount > 2000) throw new BadRequestException('Ovoz matni 1–2000 belgi bo‘lishi kerak.');
    if (!this.available()) throw new ForbiddenException('ElevenLabs yoqilmagan yoki kalit sozlanmagan.');
    let resolvedVoiceId = voiceId;
    if (language === 'en') {
      try {
        const voices = await this.listVoices('en');
        resolvedVoiceId = voiceId ? voices.find(voice => voice.voiceId === voiceId)?.voiceId : voices[0]?.voiceId;
        if (!resolvedVoiceId) throw new BadRequestException('ElevenLabs ro‘yxatidan tayyor inglizcha ovoz tanlang.');
      } catch (error) {
        if (error instanceof BadRequestException) throw error;
        return this.fallbackToEdgeTts(text, characterCount, language, error);
      }
    }
    try {
      const audio = language === 'en'
        ? await this.audio.generateReelVoice(text, resolvedVoiceId, 'en')
        : await this.audio.generateReelVoice(text, resolvedVoiceId);
      const filename = await this.saveMp3(audio);
      return { filename, characterCount, remainingWarning: characterCount > 500 };
    } catch (error) {
      return this.fallbackToEdgeTts(text, characterCount, language, error);
    }
  }

  async synthesizeWithAutoFallback(text: string, voiceId?: string, language: ReelLanguage = 'en') {
    const characterCount = text.length;
    if (!text.trim() || characterCount > 2000) throw new BadRequestException('Ovoz matni 1–2000 belgi bo‘lishi kerak.');
    if (!this.available()) {
      return this.fallbackToEdgeTts(text, characterCount, language, new Error('ElevenLabs API key not configured'));
    }
    return this.generate(text, voiceId, language);
  }

  private async fallbackToEdgeTts(
    text: string,
    characterCount: number,
    language: ReelLanguage,
    cause: unknown,
  ) {
    const reason = cause instanceof Error ? cause.message : String(cause);
    this.logger.warn(`ElevenLabs TTS failed (${reason}); falling back to free Microsoft Edge Neural TTS (${language})`);
    const filename = randomUUID() + '.mp3';
    await mkdir(reelOutputRoot, { recursive: true, mode: 0o700 });
    const outputPath = reelDownloadPath(filename);
    try {
      await synthesizeWithEdgeTts(text, outputPath, language);
      return { filename, characterCount, remainingWarning: false, provider: 'edge-tts' as const };
    } catch (edgeError) {
      await rm(outputPath, { force: true }).catch(() => undefined);
      const edgeReason = edgeError instanceof Error ? edgeError.message : String(edgeError);
      this.logger.warn(`Edge TTS fallback also failed: ${edgeReason}`);
      throw cause instanceof Error ? cause : new ServiceUnavailableException(`TTS xatolik: ${edgeReason}`);
    }
  }

  async generateMusic({ prompt, durationSec }: { prompt: string; durationSec: number }) {
    if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 1000)
      throw new BadRequestException('Musiqa prompti 1–1000 belgi bo‘lishi kerak.');
    if (!Number.isFinite(durationSec) || durationSec < 8 || durationSec > 64 ||
      Number(durationSec.toFixed(3)) !== durationSec)
      throw new BadRequestException('Musiqa davomiyligi 8–64 soniya bo‘lishi kerak.');
    const key = process.env.ELEVENLABS_API_KEY?.trim();
    if (!key || !this.available())
      throw new ForbiddenException('ElevenLabs yoqilmagan yoki kalit sozlanmagan.');

    const estimatedCredits = Math.ceil((durationSec / 60) * 900);
    const model = 'music_v2_5';
    return this.audio.withMusicBudget(key, estimatedCredits, async () => {
      let bytes: Buffer;
      try {
        const response = await fetch('https://api.elevenlabs.io/v1/music', {
          method: 'POST',
          headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: prompt.trim(), music_length_ms: Math.round(durationSec * 1000),
            force_instrumental: true, model_id: model,
          }),
          redirect: 'error',
          signal: AbortSignal.timeout(120_000),
        });
        if (!response.ok || !response.headers.get('content-type')?.startsWith('audio/mpeg'))
          throw new Error('Music request failed');
        bytes = Buffer.from(await response.arrayBuffer());
        const mp3Signature = bytes.subarray(0, 3).toString() === 'ID3' ||
          (bytes[0] === 0xff && (bytes[1] & 0xe0) === 0xe0);
        if (bytes.length < 4 || bytes.length > 10 * 1024 ** 2 || !mp3Signature)
          throw new Error('Invalid MP3');
      } catch {
        throw new ServiceUnavailableException('ElevenLabs musiqa tayyorlamadi. Tarif va Music API ruxsatini tekshiring.');
      }
      const filename = await this.saveMp3(bytes);
      return { filename, durationSec, estimatedCredits, model };
    });
  }

  private async saveMp3(bytes: Buffer) {
    const filename = randomUUID() + '.mp3';
    await mkdir(reelOutputRoot, { recursive: true, mode: 0o700 });
    await writeFile(reelDownloadPath(filename), bytes, { flag: 'wx', mode: 0o600 });
    return filename;
  }
}
