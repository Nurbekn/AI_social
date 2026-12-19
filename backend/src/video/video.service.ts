import { ImageGenerationService } from '../creative/image-generation.service';
import {
  extractStockVideoQuery,
  isValidMp4Buffer,
  RealMediaService,
} from '../creative/real-media.service';
import { extractBrandDna, resolveBrandWatermark } from '../editorial/brand-dna';
import {
  Injectable,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Logger,
  NotFoundException,
  Optional,
  ServiceUnavailableException,
} from '@nestjs/common';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { mkdir, realpath, lstat, readFile, rm, writeFile } from 'node:fs/promises';
import type { PublishReelDto, RenderClipDto } from './video.dto';
import {
  assembleInformativeReel,
  assembleProEditReel,
  assembleReel,
  generateReelCover,
  probeReelAudio,
  probeReelCoverDuration,
  replaceReelCover,
  reelCoverPath,
  reelDownloadPath,
  reelOutputPath,
  reelOutputRoot,
  reelUploadRoot,
  remixRealVideo,
  ReelNarrationTooLongError,
  RemixInputError,
} from './finish';

export type AutoReelEditMode = 'informative_en' | 'pro_edit' | 'voiceover';
import type { VideoEffect } from './video-effects';
import { FlowPromptsService } from './flow-prompts';
import { ElevenLabsService, synthesizeWithEdgeTts } from './elevenlabs.service';
import {
  listMusicTracks,
  MUSIC_LIBRARY_MAX_BYTES,
  musicLibraryPath,
} from './music-library';
import {
  hostClipPath,
  listHostClips,
  type HostClipStylize,
} from './host-clip-library';
import { InstagramService } from '../publishing/instagram.service';
import { TelegramService } from '../publishing/telegram.service';
import { normalizeChannelHandle } from '../publishing/telegram-html';
import { DatabaseService } from '../database/database.service';

const exec = promisify(execFile);

export async function probeMp4Duration(filePath: string): Promise<number | null> {
  try {
    const { stdout } = await exec(
      'ffprobe',
      [
        '-v',
        'error',
        '-show_entries',
        'format=duration',
        '-of',
        'default=noprint_wrappers=1:nokey=1',
        filePath,
      ],
      { timeout: 15_000, maxBuffer: 4096 },
    );
    const seconds = Number(stdout.trim());
    return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
  } catch {
    return null;
  }
}

export async function kenBurnsImageToMp4(
  pngPath: string,
  outputPath: string,
  durationSec = 5,
): Promise<void> {
  const dur = Math.min(14.5, Math.max(2.0, durationSec));
  const frames = Math.round(dur * 30);
  await exec(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostdin',
      '-y',
      '-loop',
      '1',
      '-i',
      pngPath,
      '-t',
      String(dur),
      '-vf',
      `scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720,zoompan=z='min(zoom+0.0007,1.10)':d=${frames}:x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':s=980x620:fps=30,format=yuv420p`,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '23',
      '-threads',
      '2',
      '-an',
      '-movflags',
      '+faststart',
      '-f',
      'mp4',
      outputPath,
    ],
    { timeout: 60_000, maxBuffer: 1024 * 1024 },
  );
}

export async function stylizeHostClipToMp4(
  inputPath: string,
  outputPath: string,
  durationSec: number,
  stylize: HostClipStylize,
): Promise<void> {
  const dur = Math.min(12, Math.max(2.0, durationSec));
  // Never darken Host Clips; apply only subtle studio contrast/color balance if requested.
  const grade =
    stylize === 'dark_noir'
      ? ',eq=contrast=1.06:saturation=0.88'
      : stylize === 'cyber_dark'
        ? ',eq=contrast=1.05:saturation=1.02,colorbalance=bs=0.05:bm=0.04'
        : '';
  await exec(
    'ffmpeg',
    [
      '-hide_banner',
      '-loglevel',
      'error',
      '-nostdin',
      '-y',
      '-i',
      inputPath,
      '-t',
      String(dur),
      '-map',
      '0:v:0',
      '-an',
      '-vf',
      `scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,format=yuv420p${grade}`,
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-crf',
      '23',
      '-threads',
      '2',
      '-movflags',
      '+faststart',
      '-f',
      'mp4',
      outputPath,
    ],
    { timeout: 60_000, maxBuffer: 1024 * 1024 },
  );
}

export async function normalizePixabayClip(
  inputPath: string,
  outputPath: string,
  knownDurationSec?: number,
  targetSec = 8,
): Promise<void> {
  const probed = (await probeMp4Duration(inputPath)) ?? knownDurationSec ?? 12;
  const startOffset = probed >= targetSec + 2 ? '1' : '0';
  const baseArgs = [
    '-hide_banner',
    '-loglevel',
    'error',
    '-nostdin',
    '-y',
    ...(startOffset !== '0' ? ['-ss', startOffset] : []),
    '-i',
    inputPath,
    '-t',
    String(targetSec),
    '-map',
    '0:v:0',
    '-an',
  ];

  try {
    await exec(
      'ffmpeg',
      [
        ...baseArgs,
        '-c:v',
        'libx264',
        '-preset',
        'veryfast',
        '-crf',
        '23',
        '-pix_fmt',
        'yuv420p',
        '-threads',
        '2',
        '-movflags',
        '+faststart',
        '-f',
        'mp4',
        outputPath,
      ],
      { timeout: 90_000, maxBuffer: 1024 * 1024 },
    );
  } catch {
    await exec(
      'ffmpeg',
      [...baseArgs, '-c', 'copy', '-movflags', '+faststart', '-f', 'mp4', outputPath],
      { timeout: 45_000, maxBuffer: 1024 * 1024 },
    );
  }
}

const RECENT_PIXABAY_HISTORY_PATH = resolve(process.cwd(), 'data', 'recent-pixabay-ids.json');
const RECENT_PIXABAY_TTL_MS = 7 * 86_400_000;

async function readRecentPixabayIds(): Promise<Set<string>> {
  try {
    const raw = await readFile(RECENT_PIXABAY_HISTORY_PATH, 'utf8');
    const parsed = JSON.parse(raw) as { ids?: Record<string, number> };
    const cutoff = Date.now() - RECENT_PIXABAY_TTL_MS;
    const active = new Set<string>();
    for (const [id, ts] of Object.entries(parsed?.ids ?? {})) {
      if (typeof ts === 'number' && ts >= cutoff) active.add(id);
    }
    return active;
  } catch {
    return new Set<string>();
  }
}

async function recordRecentPixabayIds(clipIds: readonly string[]): Promise<void> {
  const numericIds = clipIds.filter((id) => /^\d+$/.test(id));
  if (!numericIds.length) return;
  try {
    const now = Date.now();
    const cutoff = now - RECENT_PIXABAY_TTL_MS;
    let existing: Record<string, number> = {};
    try {
      const raw = await readFile(RECENT_PIXABAY_HISTORY_PATH, 'utf8');
      const parsed = JSON.parse(raw) as { ids?: Record<string, number> };
      for (const [id, ts] of Object.entries(parsed?.ids ?? {})) {
        if (typeof ts === 'number' && ts >= cutoff) existing[id] = ts;
      }
    } catch {
      existing = {};
    }
    for (const id of numericIds) existing[id] = now;
    await mkdir(resolve(process.cwd(), 'data'), { recursive: true, mode: 0o700 });
    await writeFile(RECENT_PIXABAY_HISTORY_PATH, JSON.stringify({ ids: existing }), { mode: 0o600 });
  } catch {
    /* non-fatal dedup cache write */
  }
}

function formatMediaError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  const stderr =
    error && typeof error === 'object' && 'stderr' in error && typeof error.stderr === 'string'
      ? error.stderr.replace(/\s+/g, ' ').trim().slice(0, 500)
      : '';
  return stderr ? `${message} | stderr: ${stderr}` : message;
}

@Injectable()
export class VideoService {
  private readonly logger = new Logger(VideoService.name);
  private busy = false;
  private musicRotationIndex = 0;
  private lastMusicTrack?: string;

  constructor(
    @Optional() private readonly instagram?: InstagramService,
    @Optional() private readonly db?: DatabaseService,
    @Optional() private readonly images?: ImageGenerationService,
    @Optional() private readonly flow?: FlowPromptsService,
    @Optional() private readonly elevenLabs?: ElevenLabsService,
    @Optional() private readonly realMedia?: RealMediaService,
    @Optional() private readonly telegram?: TelegramService,
  ) {}

  async render(dto: RenderClipDto) {
    if (this.busy) throw new ConflictException('Video rendering in progress');
    this.busy = true;
    try {
      return await this.createClip(dto);
    } finally {
      this.busy = false;
    }
  }

  async assemble(
    input: Parameters<typeof assembleReel>[0],
    staged: boolean,
    stagedMusic: boolean,
    stagedVoice = false,
  ) {
    if (this.busy) throw new ConflictException('Video rendering in progress');
    this.busy = true;
    try {
      let watermarkHandle = input.watermarkHandle;
      if (watermarkHandle === undefined && this.db?.brandProfile?.findFirst) {
        const policy = this.db.automationPolicy?.findUnique
          ? await this.db.automationPolicy.findUnique({ where: { id: 'owner' }, select: { setupBrandId: true } }).catch(() => null)
          : null;
        const brand = policy?.setupBrandId && this.db.brandProfile?.findUnique
          ? await this.db.brandProfile.findUnique({ where: { id: policy.setupBrandId } }).catch(() => null)
          : await this.db.brandProfile.findFirst({ orderBy: { createdAt: 'asc' } }).catch(() => null);
        watermarkHandle = resolveBrandWatermark(extractBrandDna(brand));
      }
      return await assembleReel({ ...input, watermarkHandle }, staged, stagedMusic, stagedVoice);
    } catch (error) {
      this.logger.warn(`Reel assembly failed: ${formatMediaError(error)}`);
      if (error instanceof ReelNarrationTooLongError) throw new BadRequestException(error.message);
      throw new BadRequestException('Montaj bajarilmadi. 2–15 soniyalik MP4 kliplar va yaroqli MP3 fayllardan foydalaning.');
    } finally {
      this.busy = false;
    }
  }

  async assembleProEdit(
    input: Parameters<typeof assembleProEditReel>[0],
    staged = true,
  ) {
    if (this.busy) throw new ConflictException('Video rendering in progress');
    this.busy = true;
    try {
      return await assembleProEditReel(input, staged);
    } catch (error) {
      this.logger.warn(`Pro Edit reel assembly failed: ${formatMediaError(error)}`);
      throw new BadRequestException('Pro Edit montaj bajarilmadi. Kliplar va musiqa faylini tekshiring.');
    } finally {
      this.busy = false;
    }
  }

  async assembleInformative(
    input: Parameters<typeof assembleInformativeReel>[0],
    staged = true,
  ) {
    if (this.busy) throw new ConflictException('Video rendering in progress');
    this.busy = true;
    try {
      return await assembleInformativeReel(input, staged);
    } catch (error) {
      this.logger.warn(`Informative reel assembly failed: ${formatMediaError(error)}`);
      throw new BadRequestException('Informative Reel montaji bajarilmadi. Kliplar va audio fayllarni tekshiring.');
    } finally {
      this.busy = false;
    }
  }

  private async resolveReliableBrandHandle(
    dna: ReturnType<typeof extractBrandDna>,
  ): Promise<string> {
    const fromDna = normalizeChannelHandle(resolveBrandWatermark(dna));
    if (fromDna) return fromDna;

    try {
      if (this.db?.integrationTarget?.findMany) {
        const targets = await this.db.integrationTarget.findMany({
          where: { platform: { in: ['instagram', 'telegram'] } },
          select: { platform: true, targetId: true },
        });
        for (const t of targets) {
          const parsed = normalizeChannelHandle(t.targetId);
          if (parsed) return parsed;
          if (t.platform === 'telegram' && /^-100\d+$/.test(t.targetId) && this.telegram?.getChatUsername) {
            const resolved = await this.telegram.getChatUsername(t.targetId).catch(() => null);
            const normalized = normalizeChannelHandle(resolved);
            if (normalized) return normalized;
          }
        }
      }
      if (this.telegram?.getChatUsername) {
        const resolved = await this.telegram.getChatUsername().catch(() => null);
        const normalized = normalizeChannelHandle(resolved);
        if (normalized) return normalized;
      }
    } catch {
      /* ignore optional lookup error */
    }

    const fromEnv =
      normalizeChannelHandle(process.env.INSTAGRAM_CHANNEL_HANDLE) ??
      normalizeChannelHandle(process.env.TELEGRAM_CHANNEL_HANDLE);
    if (fromEnv) return fromEnv;

    const slug = dna.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .slice(0, 28);
    return slug && /^[a-z]/.test(slug) ? `@${slug}` : '@channel';
  }

  private async pickRotatedMusicTrack(): Promise<string | undefined> {
    const savedTracks = await listMusicTracks().catch(() => []);
    if (!savedTracks.length) return undefined;
    const valid: string[] = [];
    for (const track of savedTracks) {
      try {
        const trackPath = await musicLibraryPath(track.filename);
        const stat = await lstat(trackPath);
        if (!stat.isFile() || stat.isSymbolicLink() || stat.size === 0) continue;
        await probeReelAudio(trackPath, MUSIC_LIBRARY_MAX_BYTES, true);
        valid.push(track.filename);
      } catch (error) {
        this.logger.warn(`Skipping invalid music library track "${track.filename}": ${formatMediaError(error)}`);
      }
    }
    if (!valid.length) return undefined;
    let chosen = valid[this.musicRotationIndex % valid.length];
    if (valid.length >= 2 && chosen === this.lastMusicTrack) {
      this.musicRotationIndex = (this.musicRotationIndex + 1) % valid.length;
      chosen = valid[this.musicRotationIndex % valid.length];
    }
    this.musicRotationIndex = (this.musicRotationIndex + 1) % valid.length;
    this.lastMusicTrack = chosen;
    return chosen;
  }

  async remix(...args: Parameters<typeof remixRealVideo>) {
    if (this.busy) throw new ConflictException('Video rendering in progress');
    this.busy = true;
    try {
      return await remixRealVideo(...args);
    } catch (error) {
      if (error instanceof RemixInputError) throw new BadRequestException(error.message);
      this.logger.warn(`Real video remix failed: ${formatMediaError(error)}`);
      throw new ServiceUnavailableException('Lokal montaj bajarilmadi.');
    } finally {
      this.busy = false;
    }
  }

  private pickAutoReelVoice<T extends { voiceId: string; name: string }>(
    voices: readonly T[],
    requestedVoiceId?: string,
  ): T | undefined {
    const req = requestedVoiceId?.trim();
    if (req) {
      const exact = voices.find((v) => v.voiceId === req);
      if (exact) return exact;
    }
    return (
      voices.find((v) => /\b(charlie|liam|chris|josh)\b/i.test(v.name)) ??
      voices.find((v) => /\b(adam|bill)\b/i.test(v.name)) ??
      voices[0]
    );
  }

  async autoAssembleFromPixabay(input: {
    brandId?: string;
    topic?: string;
    language?: 'en' | 'uz';
    editMode?: AutoReelEditMode;
    voiceId?: string;
    transitionPreset?: Parameters<typeof assembleReel>[0]['transitionPreset'];
    videoEffect?: VideoEffect | 'auto';
  }) {
    if (!process.env.PIXABAY_API_KEY?.trim()) {
      throw new ServiceUnavailableException('PIXABAY_API_KEY sozlanmagan.');
    }
    if (!this.flow || !this.realMedia) {
      throw new ServiceUnavailableException('Pixabay Avto-Reel xizmatlari mavjud emas.');
    }

    const editMode: AutoReelEditMode =
      input.editMode === 'pro_edit' || input.editMode === 'voiceover'
        ? input.editMode
        : 'informative_en';
    const language: 'en' | 'uz' =
      editMode === 'informative_en' ? 'en' : input.language === 'uz' ? 'uz' : 'en';

    // 1. Resolve Brand DNA
    let brandRecord: Parameters<typeof extractBrandDna>[0] = null;
    if (this.db?.brandProfile) {
      if (input.brandId && this.db.brandProfile.findUnique) {
        brandRecord = await this.db.brandProfile
          .findUnique({ where: { id: input.brandId } })
          .catch(() => null);
      }
      if (!brandRecord && this.db.automationPolicy?.findUnique && this.db.brandProfile.findUnique) {
        const policy = await this.db.automationPolicy
          .findUnique({ where: { id: 'owner' }, select: { setupBrandId: true } })
          .catch(() => null);
        if (policy?.setupBrandId) {
          brandRecord = await this.db.brandProfile
            .findUnique({ where: { id: policy.setupBrandId } })
            .catch(() => null);
        }
      }
      if (!brandRecord && this.db.brandProfile.findFirst) {
        brandRecord = await this.db.brandProfile
          .findFirst({ orderBy: { createdAt: 'asc' } })
          .catch(() => null);
      }
    }
    const dna = extractBrandDna(brandRecord);
    const brandHandle = await this.resolveReliableBrandHandle(dna);
    const brandKeywords = Array.isArray(brandRecord?.keywords) ? brandRecord.keywords : [];

    // Branch A: New DEFAULT 'informative_en' (45–65s, strict max 80s, unified segment-locked Viral Explainer)
    if (editMode === 'informative_en') {
      const trimmedTopic = input.topic?.trim();
      const plan = await this.flow.createInformative({
        topic: trimmedTopic,
        brand: dna.name,
        language: 'en',
      });
      const segments = plan.segments;
      const effectiveTopic = trimmedTopic || plan.dailyConcept;
      const fullNarration = segments.map((s) => s.narration).join(' ').replace(/\s+/g, ' ').trim();

      // 1. ALWAYS generate English voiceover FIRST (ElevenLabs primary -> automatic free Edge Neural TTS fallback)
      let voiceName: string;
      let voiceDurationSec = plan.durationSec;
      try {
        let preferredVoiceId: string | undefined;
        if (this.elevenLabs?.available()) {
          const voices = await this.elevenLabs.listVoices('en').catch(() => []);
          preferredVoiceId = this.pickAutoReelVoice(voices, input.voiceId)?.voiceId;
        }
        const generated = this.elevenLabs
          ? await this.elevenLabs.synthesizeWithAutoFallback(fullNarration, preferredVoiceId, 'en')
          : await (async () => {
              const fallbackName = randomUUID() + '.mp3';
              await mkdir(reelOutputRoot, { recursive: true, mode: 0o700 });
              await synthesizeWithEdgeTts(fullNarration, reelDownloadPath(fallbackName), 'en');
              return { filename: fallbackName };
            })();
        if (!generated?.filename?.trim()) {
          throw new Error('TTS returned an empty audio filename');
        }
        voiceName = generated.filename;
        const probedVoice = await probeMp4Duration(reelDownloadPath(generated.filename));
        if (probedVoice) {
          voiceDurationSec = Math.min(78.8, probedVoice);
        }
      } catch (error) {
        const detail = formatMediaError(error);
        this.logger.warn(`Informative EN TTS failed (ElevenLabs + Edge fallback): ${detail}`);
        throw new BadRequestException(`Ovoz yaratishda xatolik: ${detail}`);
      }

      // 2. Compute exact word-proportional start timestamps for Tip 1, Tip 2, Tip 3 callout cards
      const segWords = segments.map((s) =>
        Math.max(4, (s.narration ?? '').trim().split(/\s+/).filter(Boolean).length),
      );
      const totalWords = segWords.reduce((sum, w) => sum + w, 0);
      const cumulativeBefore: number[] = [];
      let runningWords = 0;
      for (const w of segWords) {
        cumulativeBefore.push(runningWords);
        runningWords += w;
      }
      const timedCallouts = plan.keyCallouts.slice(0, 3).map((callout, idx) => {
        const segIdx = Math.max(1, Math.min(segments.length - 2, callout.segmentIndex ?? idx + 1));
        const frac = totalWords > 0 ? (cumulativeBefore[segIdx] ?? 0) / totalWords : 0.15 + idx * 0.25;
        const startSec = Math.round(Math.max(2.6, Math.min(voiceDurationSec - 5.0, voiceDurationSec * frac)) * 100) / 100;
        return { ...callout, startSec };
      });

      // 3. Full-screen 9:16 fast-cut moving HD video timeline (ZERO static FLUX images)
      // Clip 0: Hook Host Clip (~3.0s) | Middle 10–12 clips: moving Pixabay B-roll (~2.8–3.3s each) | Last: Outro Host Clip (~4.0s)
      await mkdir(reelUploadRoot, { recursive: true, mode: 0o700 });
      const stagedFiles: Array<{ filename: string; path: string; id: string; isHostClip?: boolean }> = [];
      const rawTemps: string[] = [];
      try {
        // 3a. Optional reusable Host Clips (Hook ~3.0s + Outro ~4.0s, muted & bright studio look)
        let hookHostSlot: { filename: string; path: string; id: string; isHostClip: true } | undefined;
        let outroHostSlot: { filename: string; path: string; id: string; isHostClip: true } | undefined;
        try {
          const hostLib = await listHostClips();
          if (hostLib.clips.length > 0) {
            const hookClip = hostLib.clips.find((c) => c.role === 'hook') ?? hostLib.clips[0];
            const outroClip =
              hostLib.clips.find((c) => c.role === 'outro') ??
              (hostLib.clips.length >= 2 ? hostLib.clips[1] : hostLib.clips[0]);

            const hookSource = await hostClipPath(hookClip.id);
            const hookName = randomBytes(16).toString('hex');
            const hookPath = resolve(reelUploadRoot, hookName);
            await stylizeHostClipToMp4(hookSource, hookPath, 3.0, hostLib.stylize);
            hookHostSlot = { filename: hookName, path: hookPath, id: `host-hook:${hookClip.id}`, isHostClip: true };

            const outroSource = await hostClipPath(outroClip.id);
            const outroName = randomBytes(16).toString('hex');
            const outroPath = resolve(reelUploadRoot, outroName);
            await stylizeHostClipToMp4(outroSource, outroPath, 4.0, hostLib.stylize);
            outroHostSlot = { filename: outroName, path: outroPath, id: `host-outro:${outroClip.id}`, isHostClip: true };
          }
        } catch (error) {
          this.logger.warn(`Host clip skipped: ${formatMediaError(error)}`);
        }

        // 3b. Fetch 10–12 distinct moving Pixabay 'medium' HD MP4 clips (parallel batches of 4, 45s timeout)
        const brollQueries =
          Array.isArray(plan.brollQueries) && plan.brollQueries.length >= 6
            ? plan.brollQueries
            : segments.map((s) => s.stockQuery);
        const brandFallbackQueries = [
          ...brandKeywords,
          ...dna.contentPillars,
          dna.niche,
          effectiveTopic,
        ]
          .map((item) => extractStockVideoQuery(item, ''))
          .filter((q, idx, arr) => Boolean(q) && arr.indexOf(q) === idx)
          .slice(0, 6);
        const allowedWords = new Set<string>(
          [dna.niche, ...brandKeywords, ...dna.contentPillars, effectiveTopic, ...brollQueries]
            .join(' ')
            .toLowerCase()
            .replace(/[^a-z0-9\s]+/g, ' ')
            .split(/\s+/)
            .filter((w) => w.length >= 2),
        );

        const recentPixabayIds = await readRecentPixabayIds();
        const targetBrollCount = Math.min(12, Math.max(10, brollQueries.length));
        let candidates = await this.realMedia.fetchDistinctPixabayClips(brollQueries, {
          count: targetBrollCount,
          brandFallbackQueries,
          allowedWords,
          excludeIds: recentPixabayIds,
        });
        if (candidates.length < 6 && recentPixabayIds.size > 0) {
          candidates = await this.realMedia.fetchDistinctPixabayClips(brollQueries, {
            count: targetBrollCount,
            brandFallbackQueries,
            allowedWords,
          });
        }
        if (candidates.length < 6) {
          throw new ServiceUnavailableException(
            `Pixabay dan yetarli mos HD video topilmadi (${candidates.length}/6).`,
          );
        }

        const pixabayDownloaded: Array<{ id: string; rawPath: string; probedSec: number }> = [];
        for (let i = 0; i < candidates.length; i += 4) {
          const batch = candidates.slice(i, i + 4);
          const settled = await Promise.allSettled(
            batch.map(async (clip) => {
              const res = await fetch(clip.url, {
                headers: { 'User-Agent': 'AI-OS-RealMedia/1.0' },
                signal: AbortSignal.timeout(45_000),
              });
              if (!res.ok) throw new Error(`HTTP ${res.status}`);
              const buf = Buffer.from(await res.arrayBuffer());
              if (!buf.length || buf.length > 35 * 1024 * 1024 || !isValidMp4Buffer(buf)) {
                throw new Error('Invalid or oversized MP4 buffer');
              }
              const rawName = `pixabay-info-${randomBytes(12).toString('hex')}.mp4`;
              const rawPath = resolve(reelUploadRoot, rawName);
              rawTemps.push(rawPath);
              await writeFile(rawPath, buf, { mode: 0o600 });
              const probedSec = (await probeMp4Duration(rawPath)) ?? clip.duration;
              return { id: clip.id, rawPath, probedSec };
            }),
          );
          for (let j = 0; j < settled.length; j += 1) {
            const outcome = settled[j];
            if (outcome.status === 'fulfilled') {
              pixabayDownloaded.push(outcome.value);
            } else {
              this.logger.warn(
                `Skipping Pixabay clip ${batch[j].id} in informative_en: ${formatMediaError(outcome.reason)}`,
              );
            }
          }
        }
        if (pixabayDownloaded.length < 6) {
          throw new ServiceUnavailableException(
            `Pixabay dan yetarli video yuklab bo‘lmadi (${pixabayDownloaded.length}/6). Qayta urinib ko‘ring.`,
          );
        }

        // 3c. Compute exact fast-cut B-roll duration (~2.8–3.3s per clip) to match voiceDurationSec + 1.0s (<= 80s)
        const totalTargetSec = Math.min(80.0, voiceDurationSec + 1.0);
        const hostSec = (hookHostSlot ? 3.0 : 0) + (outroHostSlot ? 4.0 : 0);
        const desiredMiddleSec = Math.max(18.0, totalTargetSec - hostSec);
        const maxBrollSlots = Math.min(14, Math.max(10, Math.round(desiredMiddleSec / 3.0)));
        const brollSlotCount = Math.min(maxBrollSlots, Math.max(pixabayDownloaded.length, Math.min(12, Math.ceil(desiredMiddleSec / 3.3))));
        const xfadeTotal = Math.max(0, (brollSlotCount + (hookHostSlot ? 1 : 0) + (outroHostSlot ? 1 : 0) - 1) * 0.12);
        const brollClipDur = Math.round(
          Math.min(4.2, Math.max(2.6, (desiredMiddleSec + xfadeTotal) / brollSlotCount)) * 100,
        ) / 100;

        if (hookHostSlot) stagedFiles.push(hookHostSlot);

        for (let i = 0; i < brollSlotCount; i += 3) {
          const batchIndices = Array.from({ length: Math.min(3, brollSlotCount - i) }, (_, k) => i + k);
          const settled = await Promise.allSettled(
            batchIndices.map(async (slotIdx) => {
              const item = pixabayDownloaded[slotIdx % pixabayDownloaded.length];
              const stagedName = randomBytes(16).toString('hex');
              const stagedPath = resolve(reelUploadRoot, stagedName);
              await normalizePixabayClip(item.rawPath, stagedPath, item.probedSec, brollClipDur);
              return { filename: stagedName, path: stagedPath, id: item.id, isHostClip: false as const };
            }),
          );
          for (const outcome of settled) {
            if (outcome.status === 'fulfilled') stagedFiles.push(outcome.value);
          }
        }

        if (outroHostSlot) stagedFiles.push(outroHostSlot);

        const hostClipIndices = stagedFiles
          .map((f, idx) => (f.isHostClip ? idx : -1))
          .filter((idx) => idx >= 0);
        const musicLibraryName = await this.pickRotatedMusicTrack();
        const reel = await this.assembleInformative(
          {
            clipNames: stagedFiles.map((f) => f.filename),
            hostClipIndices,
            voiceName,
            musicLibraryName,
            captionText: fullNarration,
            language: 'en',
            watermarkHandle: brandHandle,
            headerWhite: plan.headerWhite,
            headerAccent: plan.headerAccent,
            hookCardTitle: plan.hookCardTitle,
            hookIcon: plan.hookIcon,
            keyCallouts: timedCallouts,
          },
          true,
        );

        const coverReady = await generateReelCover(
          reel.filename,
          reel.durationSec,
          plan.coldOpenHook,
          brandHandle,
          dna.name,
        ).then(() => true, () => false);

        const tags = plan.hashtags.map((t) => t.trim()).filter(Boolean).join(' ');
        const caption = [plan.instagramCaption || plan.dailyConcept, tags]
          .filter(Boolean)
          .join('\n\n')
          .slice(0, 2200);

        const clipIds = stagedFiles.map((f) => f.id);
        await recordRecentPixabayIds(clipIds);

        return {
          ...reel,
          coverReady,
          previewUrl: `/api/video/reels/${reel.filename}?inline=1`,
          pack: plan,
          language: 'en' as const,
          editMode,
          caption,
          clipIds,
          usedVoiceover: Boolean(voiceName),
          musicLibraryName: musicLibraryName ?? null,
        };
      } finally {
        await Promise.all([
          ...stagedFiles.map((f) => rm(f.path, { force: true }).catch(() => undefined)),
          ...rawTemps.map((p) => rm(p, { force: true }).catch(() => undefined)),
        ]);
      }
    }

    // Branch B: 'pro_edit' (12s) or 'voiceover' (20s)
    const trimmedTopic = input.topic?.trim();
    const idea = trimmedTopic ? null : await this.flow.dailyIdea({ language });
    const effectiveTopic = trimmedTopic || idea?.angle || idea?.dailyConcept || `${dna.name} daily insight`;
    const pack = await this.flow.create({
      topic: effectiveTopic,
      language,
      durationSec: 24,
      aspectRatio: '9:16',
      brand: dna.name,
      ...(idea?.coldOpenHook ? { hook: idea.coldOpenHook } : {}),
      ...(idea?.recommendedHookStyle ? { hookStyle: idea.recommendedHookStyle } : {}),
      ...(idea?.format ? { format: idea.format } : {}),
    });

    // 3. Collect 6 concrete stock queries (2 per scene) + dynamic Brand DNA fallbacks (zero hardcoded niche)
    const rawScenes = pack.clips.slice(0, 3);
    const queries: string[] = [];
    for (const clip of rawScenes) {
      const explicit = Array.isArray(clip.stockQueries) ? clip.stockQueries.filter(Boolean) : [];
      if (explicit.length >= 2) {
        queries.push(explicit[0], explicit[1]);
      } else if (explicit.length === 1) {
        queries.push(explicit[0], extractStockVideoQuery(`${clip.flowPrompt} ${clip.title}`, effectiveTopic));
      } else {
        const derived = extractStockVideoQuery(`${clip.flowPrompt} ${clip.title}`, effectiveTopic);
        const words = derived.split(/\s+/).filter(Boolean);
        queries.push(derived, words.slice(1).join(' ') || derived);
      }
    }
    const brandFallbackQueries = [
      ...brandKeywords,
      ...dna.contentPillars,
      dna.niche,
      effectiveTopic,
    ]
      .map((item) => extractStockVideoQuery(item, ''))
      .filter((q, idx, arr) => Boolean(q) && arr.indexOf(q) === idx)
      .slice(0, 6);

    const allowedWords = new Set<string>(
      [dna.niche, ...brandKeywords, ...dna.contentPillars, effectiveTopic]
        .join(' ')
        .toLowerCase()
        .replace(/[^a-z0-9\s]+/g, ' ')
        .split(/\s+/)
        .filter((w) => w.length >= 2),
    );

    const clips = await this.realMedia.fetchDistinctPixabayClips(queries.slice(0, 6), {
      count: 6,
      brandFallbackQueries,
      allowedWords,
    });
    if (clips.length < 3) {
      throw new ServiceUnavailableException('Pixabay dan mos HD video kliplar topilmadi.');
    }

    // 4. Download & trim Pixabay MP4 clips concurrently (batches of 3, 45s timeout per clip, graceful skip on timeout)
    const clipTargetSec = editMode === 'pro_edit' ? 2 : 4;
    await mkdir(reelUploadRoot, { recursive: true, mode: 0o700 });
    const stagedFiles: Array<{ filename: string; path: string; id: string }> = [];
    const rawTemps: string[] = [];
    const downloadAndStage = async (clip: (typeof clips)[number]) => {
      const res = await fetch(clip.url, {
        headers: { 'User-Agent': 'AI-OS-RealMedia/1.0' },
        signal: AbortSignal.timeout(45_000),
      });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (!buf.length || buf.length > 35 * 1024 * 1024 || !isValidMp4Buffer(buf)) {
        throw new Error('Invalid or oversized MP4 buffer');
      }
      const stagedName = randomBytes(16).toString('hex');
      const stagedPath = resolve(reelUploadRoot, stagedName);
      const rawTempPath = resolve(reelUploadRoot, `pixabay-raw-${stagedName}.mp4`);
      rawTemps.push(rawTempPath);
      await writeFile(rawTempPath, buf, { mode: 0o600 });

      const probedSec = (await probeMp4Duration(rawTempPath)) ?? clip.duration;
      await normalizePixabayClip(rawTempPath, stagedPath, probedSec, clipTargetSec);
      return { filename: stagedName, path: stagedPath, id: clip.id };
    };

    try {
      for (let i = 0; i < clips.length; i += 3) {
        const batch = clips.slice(i, i + 3);
        const settled = await Promise.allSettled(batch.map((clip) => downloadAndStage(clip)));
        for (let j = 0; j < settled.length; j += 1) {
          const outcome = settled[j];
          if (outcome.status === 'fulfilled') {
            stagedFiles.push(outcome.value);
          } else {
            this.logger.warn(
              `Skipping Pixabay clip ${batch[j].id} after download/trim error: ${formatMediaError(outcome.reason)}`,
            );
          }
        }
      }
      if (stagedFiles.length < 3) {
        throw new ServiceUnavailableException(
          `Pixabay dan yetarli video yuklab bo‘lmadi (${stagedFiles.length}/3). Qayta urinib ko‘ring.`,
        );
      }

      // 5. Validated saved trend music + optional Voiceover (only in 'voiceover' mode; ElevenLabs -> Edge TTS fallback)
      const script = (pack.fullVoiceover ?? pack.fullVoiceoverUz ?? '').trim();
      let voiceName: string | undefined;
      if (editMode === 'voiceover' && script && this.elevenLabs) {
        try {
          let preferredVoiceId: string | undefined;
          if (language === 'en' && this.elevenLabs.available()) {
            const voices = await this.elevenLabs.listVoices('en').catch(() => []);
            preferredVoiceId = this.pickAutoReelVoice(voices, input.voiceId)?.voiceId;
          }
          const generated = await this.elevenLabs.synthesizeWithAutoFallback(script, preferredVoiceId, language);
          voiceName = generated.filename;
        } catch (error) {
          this.logger.warn(`Auto-Reel voiceover skipped, continuing music-driven: ${formatMediaError(error)}`);
        }
      }

      const musicLibraryName = await this.pickRotatedMusicTrack();

      // 6. Run FFmpeg editing pipeline: Pro Edit (12s music-driven) or Voiceover (narrated, trimmed cleanly to voice+1s)
      const reel =
        editMode === 'pro_edit'
          ? await this.assembleProEdit(
              {
                clipNames: stagedFiles.map((f) => f.filename),
                editBeats: pack.editBeats,
                musicLibraryName,
                watermarkHandle: resolveBrandWatermark(dna),
              },
              true,
            )
          : await this.assemble(
              {
                clipNames: stagedFiles.map((f) => f.filename),
                language,
                voiceName,
                musicLibraryName,
                transitionPreset: input.transitionPreset ?? 'auto',
                videoEffect: input.videoEffect ?? 'auto',
                hookTitle: pack.coldOpenHook,
                autoCaptions: true,
                captionText: script || pack.coldOpenHook,
                editPlan: pack.editPlan,
                calloutBadges: pack.calloutBadges,
                watermarkHandle: resolveBrandWatermark(dna),
                unifiedDarkGrade: true,
                trimToVoiceEnd: true,
              },
              true,
              false,
              false,
            );

      // 7. Auto-cover JPEG
      const coverReady = await generateReelCover(reel.filename, reel.durationSec, pack.coldOpenHook)
        .then(() => true, () => false);

      const tags = Array.isArray(pack.hashtags)
        ? pack.hashtags.map((t) => t.trim()).filter(Boolean).join(' ')
        : '';
      const caption = [pack.instagramCaption?.trim() || pack.dailyConcept, tags]
        .filter(Boolean)
        .join('\n\n')
        .slice(0, 2200);

      return {
        ...reel,
        coverReady,
        previewUrl: `/api/video/reels/${reel.filename}?inline=1`,
        pack,
        language,
        editMode,
        caption,
        clipIds: stagedFiles.map((f) => f.id),
        usedVoiceover: Boolean(voiceName),
        musicLibraryName: musicLibraryName ?? null,
      };
    } finally {
      await Promise.all([
        ...stagedFiles.map((f) => rm(f.path, { force: true }).catch(() => undefined)),
        ...rawTemps.map((p) => rm(p, { force: true }).catch(() => undefined)),
      ]);
    }
  }

  async regenerateCover(filename: string, mode: 'auto' | 'flux', title?: string, concept?: string) {
    const seconds = await probeReelCoverDuration(filename).catch(() => {
      throw new NotFoundException('Reels fayli topilmadi.');
    });
    if (!Number.isFinite(seconds) || seconds <= 0) throw new BadRequestException('Video davomiyligi noto‘g‘ri.');
    if (mode === 'auto') {
      await generateReelCover(filename, seconds, title).catch(() => {
        throw new ServiceUnavailableException('Videodan muqova tayyorlanmadi.');
      });
    } else {
      const db = this.db;
      if (!db || !this.images) throw new ServiceUnavailableException('FLUX.1 sozlanmagan.');
      const assertRunning = async () => {
        const policy = await db.automationPolicy.findUnique({
          where: { id: 'owner' }, select: { emergencyStop: true },
        });
        if (policy?.emergencyStop) throw new ForbiddenException('Favqulodda to‘xtatish faol.');
      };
      await assertRunning();
      const provider = await this.images.eligible('@cf/black-forest-labs/flux-1-schnell');
      if (!provider || provider.funding !== 'free' || !(await this.images.reserve(provider))) {
        throw new ServiceUnavailableException('Bepul FLUX.1 kvotasi mavjud emas.');
      }
      await assertRunning();
      try {
        const signal = AbortSignal.timeout(65_000);
        const image = await provider.adapter.generate({
          width: 1080, height: 1920, requestId: randomUUID(), signal,
          prompt: `Vertical 9:16 portrait, photorealistic cinematic tech editorial. Put the main subject inside the center square, with a quiet center for an overlay. Strong lighting and clear details. No text, labels, logos or watermarks. Subject inspiration: ${concept || title || 'a modern technology workspace'}`,
        });
        signal.throwIfAborted();
        await replaceReelCover(filename, image, title);
      } catch {
        throw new ServiceUnavailableException('FLUX.1 muqova tayyorlanmadi.');
      }
    }
    return { coverReady: true };
  }

  async reelPublishStatus(id: string) {
    if (!/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw new BadRequestException('Zernio nashr ID sini tekshiring.');
    if (!this.instagram) throw new ServiceUnavailableException('Instagram xizmati mavjud emas.');
    return this.instagram.reconcile(await this.instagram.getTarget(), id);
  }

  private async readReelCover(filename: string) {
    let path: string;
    try { path = reelCoverPath(filename); } catch { return undefined; }
    const stat = await lstat(path).catch(() => null);
    if (!stat?.isFile() || stat.isSymbolicLink() || stat.size === 0 || stat.size > 8 * 1024 ** 2) return undefined;
    return new Blob([new Uint8Array(await readFile(path))], { type: 'image/jpeg' });
  }

  async publishReel(dto: PublishReelDto) {
    if (typeof dto.filename !== 'string' || !/^[a-zA-Z0-9_-]{1,80}\.mp4$/i.test(dto.filename)) {
      throw new BadRequestException('Yaroqli MP4 Reel fayl nomini yuboring.');
    }
    const caption = typeof dto.caption === 'string' ? dto.caption.trim() : '';
    if (!caption || caption.length > 2200) {
      throw new BadRequestException('Izoh (caption) 1–2200 belgi bo‘lishi kerak.');
    }
    let path: string;
    try {
      path = reelOutputPath(dto.filename);
    } catch {
      throw new BadRequestException('Yaroqli MP4 Reel fayl nomini yuboring.');
    }
    if (process.env.ENABLE_ZERNIO_PUBLISHING !== 'true') {
      throw new ForbiddenException('Instagram nashri yoqilmagan (ENABLE_ZERNIO_PUBLISHING=true emas).');
    }
    if (this.db) {
      const policy = await this.db.automationPolicy.findUnique({
        where: { id: 'owner' },
        select: { emergencyStop: true },
      });
      if (policy?.emergencyStop) {
        throw new ForbiddenException('Favqulodda to‘xtatish (Emergency stop) faol.');
      }
    }
    if (!this.instagram) {
      throw new ServiceUnavailableException('Instagram xizmati mavjud emas.');
    }
    const info = await lstat(path).catch(() => null);
    if (!info?.isFile() || info.isSymbolicLink() || info.size === 0 || info.size > 250 * 1024 ** 2) {
      throw new NotFoundException('Reels fayli topilmadi.');
    }
    const bytes = await readFile(path);
    const target = await this.instagram.getTarget();
    try {
      const cover = await this.readReelCover(dto.filename);
      const instagramThumbnail = cover
        ? await this.instagram.uploadMedia(cover, 'cover.jpg', (send) => send())
        : undefined;
      const mediaUrl = await this.instagram.uploadMedia(
        new Blob([new Uint8Array(bytes)], { type: 'video/mp4' }),
        dto.filename,
        (send) => send(),
      );
      const attemptId = randomUUID();
      const delivery = await this.instagram.publishMedia(
        target,
        caption,
        [{ url: mediaUrl, type: 'video', ...(instagramThumbnail ? { instagramThumbnail } : {}) }],
        attemptId,
      );
      if (delivery.status === 'FAILED') {
        throw new ServiceUnavailableException('Instagramga joylash muvaffaqiyatsiz tugadi (ZERNIO_POST_FAILED).');
      }
      await this.recordPublishedReel(target, caption, dto.filename, attemptId, delivery.externalId);
      return {
        status: delivery.status,
        externalId: delivery.externalId,
        ...(delivery.permalink ? { permalink: delivery.permalink } : {}),
        ...(delivery.status === 'UNCERTAIN' ? { reason: delivery.reason } : {}),
        filename: dto.filename,
      };
    } catch (error) {
      if (error instanceof ServiceUnavailableException || error instanceof BadRequestException || error instanceof ForbiddenException) {
        throw error;
      }
      this.logger.warn(`Instagram reel publish failed: ${formatMediaError(error)}`);
      throw new ServiceUnavailableException('Instagramga joylashda xatolik yuz berdi.');
    }
  }

  async publishReelToTelegram(dto: PublishReelDto) {
    if (typeof dto.filename !== 'string' || !/^[a-zA-Z0-9_-]{1,80}\.mp4$/i.test(dto.filename)) {
      throw new BadRequestException('Yaroqli MP4 Reel fayl nomini yuboring.');
    }
    const rawCaption = typeof dto.caption === 'string' ? dto.caption.trim() : '';
    let path: string;
    try {
      path = reelOutputPath(dto.filename);
    } catch {
      throw new BadRequestException('Yaroqli MP4 Reel fayl nomini yuboring.');
    }
    if (process.env.ENABLE_TELEGRAM_PUBLISHING !== 'true') {
      throw new ForbiddenException('Telegram nashri yoqilmagan (ENABLE_TELEGRAM_PUBLISHING=true emas).');
    }
    if (this.db) {
      const policy = await this.db.automationPolicy.findUnique({
        where: { id: 'owner' },
        select: { emergencyStop: true },
      });
      if (policy?.emergencyStop) {
        throw new ForbiddenException('Favqulodda to‘xtatish (Emergency stop) faol.');
      }
    }
    if (!this.telegram) {
      throw new ServiceUnavailableException('Telegram xizmati mavjud emas.');
    }
    const info = await lstat(path).catch(() => null);
    if (!info?.isFile() || info.isSymbolicLink() || info.size === 0 || info.size > 49 * 1024 ** 2) {
      throw new NotFoundException('Reels fayli topilmadi yoki Telegram 49 MB cheklovidan katta.');
    }
    const bytes = await readFile(path);
    const chatId = await this.telegram.getTarget();
    const username = await this.telegram.getChatUsername(chatId).catch(() => null);
    const footer = username ? `\n\n📲 @${username}` : '';
    const maxBody = Math.max(0, 1020 - footer.length);
    const body = rawCaption.length > maxBody ? `${rawCaption.slice(0, Math.max(0, maxBody - 1)).trimEnd()}…` : rawCaption;
    const finalCaption =
      footer && !body.toLowerCase().includes(`@${username!.toLowerCase()}`)
        ? `${body}${footer}`.trim()
        : body;
    try {
      const message = await this.telegram.publishVideo(
        chatId,
        finalCaption,
        new Blob([new Uint8Array(bytes)], { type: 'video/mp4' }),
      );
      return {
        status: 'PUBLISHED' as const,
        externalId: String(message.message_id),
        ...(username ? { permalink: `https://t.me/${username}/${message.message_id}` } : {}),
        filename: dto.filename,
      };
    } catch (error) {
      if (error instanceof ServiceUnavailableException || error instanceof BadRequestException || error instanceof ForbiddenException) {
        throw error;
      }
      this.logger.warn(`Telegram reel publish failed: ${formatMediaError(error)}`);
      throw new ServiceUnavailableException('Telegramga video yuborishda xatolik yuz berdi.');
    }
  }

  private async recordPublishedReel(
    targetId: string,
    caption: string,
    filename: string,
    attemptId: string,
    externalId?: string,
  ) {
    if (!this.db?.contentDraft?.upsert || !this.db?.publication?.upsert) return;
    try {
      let brandName = 'TechTunez';
      if (this.db.automationPolicy?.findUnique && this.db.brandProfile?.findUnique) {
        const policy = await this.db.automationPolicy.findUnique({
          where: { id: 'owner' },
          select: { setupBrandId: true },
        });
        if (policy?.setupBrandId) {
          const brand = await this.db.brandProfile.findUnique({
            where: { id: policy.setupBrandId },
            select: { name: true },
          });
          if (brand?.name) brandName = brand.name;
        }
      }
      const firstLine = caption
        .split(/\r?\n/)
        .map((line) => line.trim())
        .find((line) => line.length > 0 && !line.startsWith('#'));
      const topic = (firstLine ?? filename.replace(/\.mp4$/i, '')).slice(0, 180);
      const copyRunId = `instagram-reel:${externalId ?? attemptId}`;
      const draft = await this.db.contentDraft.upsert({
        where: { copyRunId },
        update: {},
        create: {
          copyRunId,
          topic,
          brand: brandName,
          format: 'reels',
          platform: 'instagram',
          text: caption,
          language: 'uz',
        },
        select: { id: true, revision: true },
      });
      await this.db.publication.upsert({
        where: {
          draftId_platform_targetId: {
            draftId: draft.id,
            platform: 'instagram',
            targetId,
          },
        },
        update: {
          externalId: externalId ?? null,
          status: 'PUBLISHED',
          publishedAt: new Date(),
        },
        create: {
          draftId: draft.id,
          draftRevision: draft.revision,
          platform: 'instagram',
          targetId,
          externalId: externalId ?? null,
          status: 'PUBLISHED',
          publishedAt: new Date(),
        },
      });
    } catch (error) {
      this.logger.warn(`Failed to record published Reel in analytics: ${formatMediaError(error)}`);
    }
  }

  private async createClip(dto: RenderClipDto) {
    if (!/^[a-zA-Z0-9_-]{1,80}\.mp4$/i.test(dto.filename))
      throw new BadRequestException('Invalid filename');
    const inputRoot = await realpath(resolve('storage/videos/input'));
    const outputRoot = resolve('storage/videos/output');
    await mkdir(outputRoot, { recursive: true });
    const input = resolve(inputRoot, dto.filename);
    const info = await lstat(input).catch(() => null);
    if (!info?.isFile() || info.isSymbolicLink() || info.size > 2 * 1024 ** 3)
      throw new BadRequestException('Invalid input video');

    const sizes = {
      vertical: [1080, 1920],
      horizontal: [1920, 1080],
      square: [1080, 1080],
    };
    const [width, height] = sizes[dto.format];
    const filename = `${randomUUID()}.mp4`;
    const output = resolve(outputRoot, filename);
    const filter = [
      `scale=${width}:${height}:force_original_aspect_ratio=decrease`,
      `pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2`,
      'setsar=1',
    ].join(',');

    try {
      await exec(
        'ffmpeg',
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-nostdin',
          '-n',
          '-ss',
          String(dto.start),
          '-f',
          'mov',
          '-protocol_whitelist',
          'file',
          '-i',
          input,
          '-t',
          String(dto.duration),
          '-map',
          '0:v:0',
          '-map',
          '0:a:0?',
          '-map_metadata',
          '-1',
          '-vf',
          filter,
          '-r',
          '30',
          '-c:v',
          'libx264',
          '-preset',
          'fast',
          '-crf',
          '23',
          '-threads',
          '2',
          '-pix_fmt',
          'yuv420p',
          '-c:a',
          'aac',
          '-b:a',
          '128k',
          '-movflags',
          '+faststart',
          output,
        ],
        { timeout: 180000, maxBuffer: 1024 * 1024 },
      );
      const rendered = await lstat(output);
      if (!rendered.isFile() || rendered.size === 0)
        throw new Error('Empty video output');
      return {
        status: 'COMPLETED',
        filename,
        requestedDuration: dto.duration,
        width,
        height,
      };
    } catch {
      await rm(output, { force: true });
      throw new ServiceUnavailableException('Video rendering failed');
    }
  }
}
