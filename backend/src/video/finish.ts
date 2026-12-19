import sharp from 'sharp';
import { isVideoEffect } from './video-effects';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { lstat, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { exportSubtitles, importSubtitles } from '../studio/studio-spec';
import { generateAssSubtitles, normalizeUzbekLatin } from './captions-ass';
import { musicLibraryPath } from './music-library';

const exec = promisify(execFile);
const root = resolve('storage/videos/output');

function file(name: string, extension: 'mp4' | 'srt' | 'mp3'): string {
  if (!new RegExp(`^[a-zA-Z0-9_-]{1,80}\\.${extension}$`, 'i').test(name)) {
    throw new Error('Invalid media filename');
  }
  return resolve(root, name);
}

async function validFile(path: string, maxBytes = 2 * 1024 ** 3): Promise<void> {
  const info = await lstat(path);
  if (
    !info.isFile() ||
    info.isSymbolicLink() ||
    info.size === 0 ||
    info.size > maxBytes
  ) {
    throw new Error('Invalid media file');
  }
}

async function duration(path: string): Promise<number> {
  const { stdout } = await exec(
    'ffprobe',
    [
      '-v',
      'error',
      '-show_entries',
      'format=duration',
      '-of',
      'default=noprint_wrappers=1:nokey=1',
      path,
    ],
    { timeout: 15000, maxBuffer: 1024 },
  );
  const seconds = Number(stdout.trim());
  if (!Number.isFinite(seconds) || seconds <= 0)
    throw new Error('Invalid media duration');
  return seconds;
}

export async function captionClip(
  clipName: string,
  srtName: string,
): Promise<string> {
  const clip = file(clipName, 'mp4');
  const srt = file(srtName, 'srt');
  await Promise.all([validFile(clip), validFile(srt)]);
  await mkdir(root, { recursive: true });
  const name = `${randomUUID()}.mp4`;
  const output = file(name, 'mp4');
  try {
    // ffmpeg interprets filter paths; validated basenames keep the expression literal.
    await exec(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-nostdin',
        '-n',
        '-i',
        clip,
        '-vf',
        `subtitles=${srt}:force_style='FontSize=18,Outline=2,Alignment=2'`,
        '-c:v',
        'libx264',
        '-threads',
        '2',
        '-c:a',
        'copy',
        output,
      ],
      { timeout: 180000, maxBuffer: 1024 * 1024 },
    );
    await validFile(output);
    return name;
  } catch (error) {
    await rm(output, { force: true });
    throw error;
  }
}

export async function dubClip(
  captionedName: string,
  voiceName: string,
): Promise<string> {
  const clip = file(captionedName, 'mp4');
  const voice = file(voiceName, 'mp3');
  await Promise.all([validFile(clip), validFile(voice)]);
  const [clipDuration, voiceDuration] = await Promise.all([
    duration(clip),
    duration(voice),
  ]);
  if (voiceDuration > clipDuration)
    throw new Error('Voice exceeds clip duration');
  const name = `${randomUUID()}.mp4`;
  const output = file(name, 'mp4');
  try {
    await exec(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-nostdin',
        '-n',
        '-i',
        clip,
        '-vn',
        '-i',
        voice,
        '-map',
        '0:v:0',
        '-map',
        '1:a:0',
        '-c:v',
        'copy',
        '-c:a',
        'aac',
        '-af',
        'apad',
        '-shortest',
        output,
      ],
      { timeout: 180000, maxBuffer: 1024 * 1024 },
    );
    await validFile(output);
    return name;
  } catch (error) {
    await rm(output, { force: true });
    throw error;
  }
}

export const reelOutputRoot = root;
export const reelUploadRoot = resolve('storage/videos/reel-staging');

export function reelDownloadPath(filename: string) {
  if (!/^[a-f0-9-]{36}\.(?:mp4|mp3)$/.test(filename)) throw new Error('Invalid reel filename');
  return resolve(root, filename);
}

export function reelCoverPath(filename: string) {
  if (!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}\.mp4$/.test(filename)) throw new Error('Invalid Reel filename');
  return resolve(root, filename.replace(/\.mp4$/, '.cover.jpg'));
}

export function reelCoverOverlay(
  hookTitle?: string,
  brandHandle?: string | null,
  brandName?: string | null,
) {
  const title = formatHookTitle(hookTitle) ?? formatHookTitle(brandName ?? undefined) ?? 'AI OS';
  const lines = splitHookLines(title);
  const size = Math.min(74, Math.floor(880 / Math.max(...lines.map((line) => line.length))));
  const text = lines.map((line, index) => {
    const escaped = line.replace(/[&<>]/g, (value) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[value]!);
    return `<tspan x="540" y="${960 + (index - (lines.length - 1) / 2) * 86}">${escaped}</tspan>`;
  }).join('');
  const cleanHandle = brandHandle?.trim()
    ? brandHandle.trim().replace(/[&<>]/g, (value) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[value]!)
    : '';
  const handleLine = cleanHandle
    ? `<text x="540" y="1053" text-anchor="middle" fill="#ddd6fe" font-family="DejaVu Sans" font-size="26">${cleanHandle}</text>`
    : '';
  return Buffer.from(`<svg width="1080" height="1920" xmlns="http://www.w3.org/2000/svg">
    <rect x="64" y="806" width="952" height="288" rx="32" fill="#07101e" fill-opacity=".84"/>
    <rect x="492" y="837" width="96" height="5" rx="2" fill="#a78bfa"/>
    <text text-anchor="middle" dominant-baseline="middle" fill="white" font-family="DejaVu Sans" font-weight="bold" font-size="${size}">${text}</text>
    ${handleLine}
  </svg>`);
}

export async function generateReelCover(
  filename: string,
  durationSec: number,
  hookTitle?: string,
  brandHandle?: string | null,
  brandName?: string | null,
) {
  const output = reelCoverPath(filename);
  const video = reelDownloadPath(filename);
  const scratch = await mkdtemp(resolve(root, '.cover-'));
  try {
    let best: { frame: string; score: number } | undefined;
    for (const [index, fraction] of [0.45, 0.5, 0.55, 0.34, 0.66].entries()) {
      const frame = resolve(scratch, `sample-${index}.jpg`);
      await exec('ffmpeg', [
        '-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-threads', '2',
        '-ss', String(durationSec * fraction), ...localMov, '-i', video,
        '-map', '0:v:0', '-frames:v', '1', '-q:v', '2', '-threads', '2', frame,
      ], { timeout: 15_000, maxBuffer: 65_536 });
      const stats = await sharp(frame).stats();
      const brightness = stats.channels.reduce((sum, channel) => sum + channel.mean, 0) / 3;
      const score = stats.sharpness + Math.min(brightness, 150) / 24;
      if (brightness >= 28 && (!best || score > best.score)) best = { frame, score };
    }
    const fallback = Buffer.from('<svg width="1080" height="1920" xmlns="http://www.w3.org/2000/svg"><defs><linearGradient id="bg" x2="1" y2="1"><stop stop-color="#243d76"/><stop offset="1" stop-color="#624880"/></linearGradient></defs><rect width="1080" height="1920" fill="url(#bg)"/></svg>');
    const staged = resolve(scratch, 'cover.jpg');
    await sharp(best?.frame ?? fallback).resize(1080, 1920, { fit: 'cover' })
      .composite([{ input: reelCoverOverlay(hookTitle, brandHandle, brandName) }]).jpeg({ quality: 92 }).toFile(staged);
    await rename(staged, output);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

export async function probeReelCoverDuration(filename: string) {
  reelCoverPath(filename);
  const path = reelDownloadPath(filename);
  await validFile(path, 250 * 1024 ** 2);
  const video = await probeReelVideo(path);
  return video.videoDuration > 0 ? video.videoDuration : video.seconds;
}

export async function replaceReelCover(filename: string, source: string | Buffer, hookTitle?: string) {
  const output = reelCoverPath(filename);
  await validFile(reelDownloadPath(filename));
  if (typeof source === 'string') await validFile(source, 8 * 1024 ** 2);
  const scratch = await mkdtemp(resolve(root, '.cover-'));
  try {
    const image = sharp(source, { limitInputPixels: 24_000_000 });
    const { format } = await image.metadata();
    if (format !== 'jpeg' && format !== 'png') throw new Error('Invalid cover image');
    const staged = resolve(scratch, 'cover.jpg');
    const cover = image.rotate().resize(1080, 1920, { fit: 'cover' }).flatten({ background: '#07101e' });
    if (typeof source !== 'string') cover.composite([{ input: reelCoverOverlay(hookTitle) }]);
    await cover.jpeg({ quality: 92 }).toFile(staged);
    await rename(staged, output);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

export function reelOutputPath(filename: string) {
  return file(filename, 'mp4');
}

function reelInput(name: string, extension: 'mp4' | 'srt' | 'mp3', staged: boolean) {
  if (staged) {
    if (!/^[a-f0-9]{32}$/.test(name)) throw new Error('Invalid staged media');
    return resolve(reelUploadRoot, name);
  }
  if (extension === 'mp4') {
    if (!/^[a-zA-Z0-9_-]{1,80}\.mp4$/i.test(name)) throw new Error('Invalid clip filename');
    return resolve('storage/videos/input', name);
  }
  return file(name, extension);
}

const localMov = ['-protocol_whitelist', 'file', '-f', 'mov', '-enable_drefs', '0'];
const localMp3 = ['-protocol_whitelist', 'file', '-f', 'mp3'];
const localMp3Input = ['-vn', ...localMp3];
const reelAudio = 'aformat=sample_rates=48000:channel_layouts=stereo';

export async function probeReelAudio(path: string, maxBytes?: number, requireMp3 = false): Promise<void> {
  await validFile(path, maxBytes);
  const { stdout } = await exec('ffprobe', [
    '-v', 'error', ...localMp3,
    '-show_entries', 'stream=codec_type,codec_name,sample_rate:stream_disposition=attached_pic',
    '-of', 'json', path,
  ], { timeout: 15_000, maxBuffer: 32_768 });
  const probe = JSON.parse(stdout) as {
    streams?: { codec_type?: string; codec_name?: string; sample_rate?: string }[];
  };
  // Ignore embedded cover-art video streams (e.g. mjpeg/png attached_pic); require at least one audio stream.
  const hasAudio = probe.streams?.some((stream) =>
    stream.codec_type === 'audio' && (!requireMp3 || (stream.codec_name === 'mp3' && Number(stream.sample_rate) > 0))) === true;
  if (!hasAudio) throw new Error('Audio file contains no valid audio stream');
}

async function probeReelVideo(path: string) {
  const { stdout } = await exec('ffprobe', [
    '-v', 'error', ...localMov,
    '-show_entries', 'format=duration:stream=codec_type,width,height,duration:stream_disposition=attached_pic', '-of', 'json', path,
  ], { timeout: 15_000, maxBuffer: 32_768 });
  const probe = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: { codec_type?: string; width?: number; height?: number; duration?: string; disposition?: { attached_pic?: number } }[];
  };
  const video = probe.streams?.find((stream) => stream.codec_type === 'video' && stream.disposition?.attached_pic !== 1);
  if (!video?.width || !video.height || video.width > 4096 || video.height > 4096)
    throw new Error('Invalid video dimensions');
  const videoDuration = Number(video.duration);
  return {
    seconds: Number(probe.format?.duration),
    videoDuration,
    hasAudio: probe.streams?.some((stream) => stream.codec_type === 'audio') === true,
  };
}

async function reelClip(path: string) {
  await validFile(path);
  const { seconds, videoDuration, hasAudio } = await probeReelVideo(path);
  const effective = Number.isFinite(videoDuration) && videoDuration > 0 ? videoDuration : seconds;
  if (!Number.isFinite(effective) || effective < 2 || effective > 15)
    throw new Error(`Use Flow MP4 clips between 2 and 15 seconds (got ${effective}s) and at most 4096 pixels per side`);
  return { hasAudio, seconds: effective };
}

export function formatHookTitle(raw?: string): string | undefined {
  if (typeof raw !== 'string') return undefined;
  // Normalize strictly to single-line printable ASCII Uzbek Latin (no \r, \n, \u00A0, emojis,
  // or non-basic-Latin glyphs) so FFmpeg drawtext never renders a "□" tofu box.
  const cleaned = normalizeUzbekLatin(raw).slice(0, 80).trim();
  return cleaned || undefined;
}

function splitHookLines(text: string, maxChars = 26): string[] {
  if (text.length <= maxChars) return [text];
  const words = text.split(' ');
  const lines: string[] = [];
  let current = '';
  for (const word of words) {
    if (!current) {
      current = word;
    } else if (current.length + 1 + word.length <= maxChars && lines.length === 0) {
      current += ' ' + word;
    } else if (lines.length === 0) {
      lines.push(current);
      current = word;
    } else {
      current += ' ' + word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

async function processReelVoice(voicePath: string, directory: string) {
  const wave = resolve(directory, 'narration.wav');
  await exec('ffmpeg', [
    '-hide_banner', '-loglevel', 'error', '-nostdin', '-n',
    ...localMp3Input, '-i', voicePath, '-map', '0:a:0',
    '-af', 'silenceremove=start_periods=1:start_duration=0.02:start_threshold=-45dB:start_silence=0.03:' +
      'stop_periods=-1:stop_duration=0.35:stop_threshold=-45dB:stop_silence=0.25,atempo=1.06',
    '-ar', '48000', '-c:a', 'pcm_s16le', wave,
  ], { timeout: 30_000, maxBuffer: 65_536 });
  return { wave, seconds: await duration(wave) };
}

async function transcribeReelVoice(voicePath: string, maxDuration: number, directory: string, language: 'uz' | 'en') {
  const model = process.env.STUDIO_WHISPER_MODEL;
  const executable = process.env.STUDIO_WHISPER_CLI || 'whisper-cli';
  if (!model || !isAbsolute(model)) return undefined;
  if (process.env.STUDIO_WHISPER_CLI && !isAbsolute(executable)) return undefined;
  const info = await lstat(model).catch(() => null);
  if (!info?.isFile() || !info.size || info.size > 4 * 1024 ** 3) return undefined;

  const wave = resolve(directory, 'speech.wav');
  await exec(
    'ffmpeg',
    [
      '-hide_banner', '-loglevel', 'error', '-nostdin', '-n',
      '-protocol_whitelist', 'file', '-f', 'wav', '-i', voicePath,
      '-map', '0:a:0', '-t', String(maxDuration),
      '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wave,
    ],
    { timeout: 15_000, maxBuffer: 65_536 },
  );
  const prefix = resolve(directory, 'voice-transcript');
  await exec(
    executable,
    [
      '-ng', '-t', '2', '-m', model, '-l', language, '-sns', '-nf',
      '-ml', '18', '-sow', '-f', wave, '-osrt', '-of', prefix,
    ],
    { timeout: 25_000, maxBuffer: 512 * 1024, killSignal: 'SIGKILL' },
  );
  const srtPath = prefix + '.srt';
  const stat = await lstat(srtPath).catch(() => null);
  if (!stat?.isFile() || !stat.size || stat.size > 512_000) return undefined;
  const cues = importSubtitles(await readFile(srtPath, 'utf8'), maxDuration, true);
  return cues.length ? cues : undefined;
}

async function buildReelCaptionsAss(
  voicePath: string,
  voiceDuration: number,
  captionText: string | undefined,
  directory: string,
  language: 'uz' | 'en',
): Promise<string | undefined> {
  const text = captionText?.trim();
  if (!text) return undefined;
  // Whisper contributes timings only. The supplied script remains authoritative.
  let segments: Awaited<ReturnType<typeof transcribeReelVoice>>;
  try {
    const cues = await transcribeReelVoice(voicePath, voiceDuration, directory, language);
    if (cues?.length) {
      const activeSpan = cues.reduce((sum, cue) => sum + cue.end - cue.start, 0);
      const outerSpan = cues[cues.length - 1].end - cues[0].start;
      if (activeSpan >= voiceDuration * 0.45 && outerSpan >= voiceDuration * 0.6) segments = cues;
    }
  } catch {
    // Use punctuation-weighted timing if local Whisper is unavailable.
  }
  return generateAssSubtitles({ text, durationSec: voiceDuration, segments }) || undefined;
}

export interface ReelEditPlanInput {
  transitionPreset?: string;
  videoEffect?: string;
  pace?: string;
  musicMood?: string;
}

const PRESET_TRANSITIONS: Record<'energetic' | 'cinematic' | 'punchy', readonly string[]> = {
  energetic: ['zoomin', 'smoothleft', 'circleopen'],
  cinematic: ['dissolve', 'smoothleft', 'fade'],
  punchy: ['circleopen', 'zoomin', 'smoothleft'],
};

const PACE_CONFIG = {
  fast: { xfadeDuration: 0.4, bodyZoomGain: 0.06, fadeOutSec: 0.35 },
  balanced: { xfadeDuration: 0.45, bodyZoomGain: 0.05, fadeOutSec: 0.45 },
  dramatic: { xfadeDuration: 0.5, bodyZoomGain: 0.035, fadeOutSec: 0.55 },
} as const;

const CAPCUT_TRANSITIONS = {
  whip: { transitions: ['smoothleft', 'smoothright', 'smoothup'], xfadeDuration: 0.26 },
  zoom: { transitions: ['zoomin'], xfadeDuration: 0.24 },
  glitch: { transitions: ['pixelize', 'hlslice', 'vuslice'], xfadeDuration: 0.22 },
  clock: { transitions: ['radial', 'circleopen'], xfadeDuration: 0.32 },
  flash: { transitions: ['fadeblack', 'fadegrays'], xfadeDuration: 0.22 },
} as const;

export function isReelTransitionPreset(value: unknown): value is 'auto' | keyof typeof CAPCUT_TRANSITIONS {
  return typeof value === 'string' && (value === 'auto' || Object.hasOwn(CAPCUT_TRANSITIONS, value));
}

const EDGE_TRIM_SEC = 0.12;
const EDGE_TRIM_MIN_CLIP_SEC = 4;
const MAX_REEL_STRETCH = 1.2;
const VOICE_END_MARGIN = 2 / 30;

export class ReelNarrationTooLongError extends Error {
  constructor() {
    super('Ovoz kliplarga sig‘madi. Ovoz matnini qisqartiring yoki qisqaroq MP3 yuklang.');
  }
}

export function resolveEditPlan(raw?: ReelEditPlanInput, selection?: string) {
  const presetKey =
    raw?.transitionPreset === 'cinematic' || raw?.transitionPreset === 'punchy'
      ? raw.transitionPreset
      : 'energetic';
  const paceKey =
    raw?.pace === 'fast' || raw?.pace === 'dramatic'
      ? raw.pace
      : 'balanced';
  const manual = isReelTransitionPreset(selection) && selection !== 'auto' ? selection : undefined;
  const preset = manual ? CAPCUT_TRANSITIONS[manual] : undefined;
  const pace = PACE_CONFIG[paceKey];
  return {
    transitionPreset: presetKey,
    pace: paceKey,
    ...pace,
    transitions: preset?.transitions ?? PRESET_TRANSITIONS[presetKey],
    xfadeDuration: preset?.xfadeDuration ?? pace.xfadeDuration,
    punchIn: manual === 'zoom',
    accent: manual ? (manual === 'whip' || manual === 'clock' ? 'whoosh' : 'impact') : undefined,
  };
}

export async function assembleReel(
  {
    clipNames,
    language = 'uz',
    voiceName,
    musicName,
    musicLibraryName,
    transitionPreset,
    videoEffect,
    hookTitle,
    autoCaptions,
    captionText,
    editPlan,
    calloutBadges,
    watermarkHandle,
    unifiedDarkGrade,
    trimToVoiceEnd,
  }: {
    clipNames: string[];
    language?: 'uz' | 'en';
    voiceName?: string;
    musicName?: string;
    musicLibraryName?: string;
    transitionPreset?: string;
    videoEffect?: string;
    hookTitle?: string;
    autoCaptions?: boolean;
    captionText?: string;
    editPlan?: ReelEditPlanInput;
    calloutBadges?: string[];
    watermarkHandle?: string | null;
    unifiedDarkGrade?: boolean;
    trimToVoiceEnd?: boolean;
  },
  staged = false,
  stagedMusic = staged,
  stagedVoice = false,
) {
  if (!Array.isArray(clipNames) || clipNames.length < 1 || clipNames.length > 12)
    throw new Error('Use 1–12 Flow clips');
  const clips = clipNames.map((name) => reelInput(name, 'mp4', staged));
  const voice = voiceName
    ? stagedVoice
      ? reelInput(voiceName, 'mp3', true)
      : reelDownloadPath(voiceName)
    : undefined;
  if (voice && !stagedVoice && !voice.endsWith('.mp3')) throw new Error('Invalid voice filename');
  if (musicName && musicLibraryName) throw new Error('Choose one music track');
  const music = musicLibraryName ? await musicLibraryPath(musicLibraryName)
    : musicName ? reelInput(musicName, 'mp3', stagedMusic) : undefined;
  const [clipMeta] = await Promise.all([
    Promise.all(clips.map(reelClip)),
    Promise.all([voice, music].filter((item): item is string => Boolean(item)).map((item) => probeReelAudio(item))),
  ]);
  const formattedHook = formatHookTitle(hookTitle);
  const hookLines = formattedHook ? splitHookLines(formattedHook) : [];
  await mkdir(root, { recursive: true, mode: 0o700 });
  const temporary = voice || formattedHook || calloutBadges?.length
    ? await mkdtemp(resolve(root, '.assemble-'))
    : undefined;
  const filename = randomUUID() + '.mp4';
  const output = reelDownloadPath(filename);

  try {
    const narration = voice && temporary ? await processReelVoice(voice, temporary) : undefined;
    const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-filter_complex_threads', '2'];
    for (const clip of clips) {
      args.push('-threads', '2', ...localMov, '-i', clip);
    }
    if (narration) args.push('-protocol_whitelist', 'file', '-f', 'wav', '-i', narration.wave);
    if (music) args.push('-stream_loop', '-1', ...localMp3Input, '-i', music);

    const clipStarts = clipMeta.map(({ seconds }) => (seconds >= EDGE_TRIM_MIN_CLIP_SEC ? EDGE_TRIM_SEC : 0));
    const segDurations = clipMeta.map(({ seconds }, idx) =>
      Math.min(8, Math.round((seconds - clipStarts[idx] * 2) * 1000) / 1000),
    );
    const baseScale =
      'scale=1080:1920:force_original_aspect_ratio=increase:out_color_matrix=bt709:out_range=tv,' +
      'crop=1080:1920:(iw-1080)/2:(ih-1920)/2,' +
      'setsar=1,fps=30,format=yuv420p,' +
      'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv';
    const audio = reelAudio;
    const filters: string[] = [];
    const order = clips.map((_, index) => index);
    const plan = resolveEditPlan(editPlan, transitionPreset);
    const effect = isVideoEffect(videoEffect) ? videoEffect : editPlan?.videoEffect;
    for (const index of order) {
      const length = segDurations[index];
      const start = clipStarts[index];
      const punch = plan.punchIn && index > 0 ? '+0.045*max(0,1-t/0.24)' : '';
      const zoomExpr = `1+${plan.bodyZoomGain}*min(1,t/${length})${punch}`;
      const motion = `scale=w='trunc(1080*${zoomExpr}/2)*2':h='trunc(1920*${zoomExpr}/2)*2':eval=frame,crop=1080:1920:(iw-1080)/2:(ih-1920)/2,setsar=1,settb=1/30`;
      const color = effect === 'colors_off' && index === 0 ? ',hue=s=0' : '';
      filters.push(`[${index}:v:0]trim=start=${start},setpts=PTS-STARTPTS,${baseScale},trim=duration=${length},${motion}${color}[v${index}]`);
      if (!voice) {
        filters.push(clipMeta[index].hasAudio
          ? `[${index}:a:0]atrim=start=${start},asetpts=PTS-STARTPTS,${audio},apad,atrim=duration=${length}[a${index}]`
          : `anullsrc=r=48000:cl=stereo,atrim=duration=${length}[a${index}]`);
      }
    }

    const xfadeTransitions = plan.transitions;
    const xfadeDuration = plan.xfadeDuration;
    const canXfade = segDurations.length >= 2 && segDurations.every((d) => d >= xfadeDuration * 3);
    const clipWindows = [{ start: 0, end: segDurations[0] }];
    let total: number;
    if (canXfade) {
      let running = segDurations[0];
      let prevV = `v${order[0]}`;
      let prevA = `a${order[0]}`;
      for (let i = 1; i < order.length; i += 1) {
        const curV = `v${order[i]}`;
        const curA = `a${order[i]}`;
        const offset = Math.max(0, Math.round((running - xfadeDuration) * 1000) / 1000);
        const transition = xfadeTransitions[(i - 1) % xfadeTransitions.length];
        const outV = i === order.length - 1 ? 'vconcat' : `vx${i}`;
        const outA = i === order.length - 1 ? 'ambient' : `ax${i}`;
        filters.push(`[${prevV}][${curV}]xfade=transition=${transition}:duration=${xfadeDuration}:offset=${offset}[${outV}]`);
        if (!voice) {
          filters.push(`[${prevA}][${curA}]acrossfade=d=${xfadeDuration}:c1=qsin:c2=qsin[${outA}]`);
        }
        running = Math.round((offset + segDurations[i]) * 1000) / 1000;
        clipWindows.push({ start: offset, end: running });
        prevV = outV;
        prevA = outA;
      }
      total = running;
    } else {
      filters.push(
        voice
          ? order.map((index) => `[v${index}]`).join('') + `concat=n=${order.length}:v=1:a=0[vconcat]`
          : order.map((index) => `[v${index}][a${index}]`).join('') + `concat=n=${order.length}:v=1:a=1[vconcat][ambient]`,
      );
      let cursor = segDurations[0];
      for (let i = 1; i < segDurations.length; i += 1) {
        const next = Math.round((cursor + segDurations[i]) * 1000) / 1000;
        clipWindows.push({ start: cursor, end: next });
        cursor = next;
      }
      total = Math.round(segDurations.reduce((sum, len) => sum + len, 0) * 1000) / 1000;
    }

    // A single clock change slows every clip and transition by the same factor.
    const minimumVoiceTotal = narration ? narration.seconds + VOICE_END_MARGIN : 0;
    if (minimumVoiceTotal > total * MAX_REEL_STRETCH) throw new ReelNarrationTooLongError();
    const stretch = narration && minimumVoiceTotal > total
      ? Math.min(MAX_REEL_STRETCH, (narration.seconds + 0.5) / total)
      : 1;
    total = Math.round(total * stretch * 1000) / 1000;
    if (trimToVoiceEnd && narration) {
      total = Math.min(total, Math.round((narration.seconds + 1.0) * 1000) / 1000);
    }

    const badgeOverlays = Array.isArray(calloutBadges)
      ? calloutBadges
          .slice(0, clipWindows.length)
          .map((raw, idx) => {
            const text = typeof raw === 'string' ? normalizeUzbekLatin(raw).slice(0, 32).trim() : '';
            const win = clipWindows[idx];
            if (!text || !win) return undefined;
            const bStart = Math.round(Math.max(win.start * stretch + 0.15, formattedHook ? 2.55 : 0.15) * 1000) / 1000;
            const bEnd = Math.round(Math.min(win.end * stretch - 0.15, bStart + 3.8) * 1000) / 1000;
            if (bEnd - bStart < 0.6) return undefined;
            return { idx, text, start: bStart, end: bEnd };
          })
          .filter((item): item is { idx: number; text: string; start: number; end: number } => Boolean(item))
      : [];
    let captionsAss: string | undefined;
    if (autoCaptions !== false && narration && temporary) {
      captionsAss = await buildReelCaptionsAss(narration.wave, narration.seconds, captionText, temporary, language);
      if (captionsAss) {
        await writeFile(resolve(temporary, 'captions.ass'), captionsAss, { mode: 0o600 });
      }
    }
    const retime = stretch > 1 ? `settb=AVTB,setpts=${stretch}*(PTS-STARTPTS),fps=30` : 'null';
    const videoChain: string[] = [];
    filters.push(`[vconcat]${retime}[timedVideo]`);
    let videoSource = '[timedVideo]';
    if (effect === 'opening_blur') {
      filters.push(
        '[timedVideo]split=2[sharp][soft]',
        "[soft]gblur=sigma=8:steps=2:enable='lt(t,0.45)'[blurred]",
        "[sharp][blurred]blend=all_expr='A+(B-A)*max(0,1-T/0.45)':enable='lt(t,0.45)'[focused]",
      );
      videoSource = '[focused]';
    } else if (effect === 'cinema') {
      videoChain.push('vignette=angle=PI/10', 'eq=contrast=1.06:saturation=1.05');
    } else if (effect === 'rgb_glitch') {
      const windows = clipWindows.map(({ start }) => {
        const at = (start * stretch).toFixed(3);
        return `(gte(t,${at})*lt(t,${(Number(at) + 0.15).toFixed(3)}))`;
      });
      videoChain.push('format=gbrp',
        `rgbashift=rh=4:bh=-4:edge=smear:enable='${windows.join('+')}'`, 'format=yuv420p');
    }
    if (unifiedDarkGrade && effect !== 'cinema') {
      videoChain.push('eq=brightness=-0.06:contrast=1.12:saturation=0.92', 'vignette=angle=PI/9');
    }
    if (hookLines.length > 0 && temporary) {
      // Write each hook line to its own single-line ASCII textfile (zero \n inside drawtext)
      // to guarantee no "□" tofu boxes and no filter-graph injection.
      const isTwoLine = hookLines.length >= 2;
      const fontSize = isTwoLine ? 46 : 52;
      const yPositions = isTwoLine ? [220, 292] : [240];
      for (let i = 0; i < Math.min(2, hookLines.length); i += 1) {
        const hookFile = i === 0 ? 'hook.txt' : `hook-${i + 1}.txt`;
        await writeFile(resolve(temporary, hookFile), hookLines[i], { mode: 0o600 });
        videoChain.push(
          `drawtext=textfile=${hookFile}:expansion=none:font='DejaVu Sans Bold':fontsize=${fontSize}:fontcolor=white:box=1:boxcolor=black@0.68:boxborderw=20:x=(w-text_w)/2:y=${yPositions[i]}:enable='between(t,0,2.5)':alpha='if(lt(t,2.1),1,max(0,(2.5-t)/0.4))'`,
        );
      }
    }
    if (temporary && badgeOverlays.length > 0) {
      for (const badge of badgeOverlays) {
        const fileName = `badge-${badge.idx}.txt`;
        await writeFile(resolve(temporary, fileName), badge.text, { mode: 0o600 });
        const fadeInEnd = Math.round((badge.start + 0.25) * 1000) / 1000;
        const fadeOutStart = Math.round((badge.end - 0.25) * 1000) / 1000;
        videoChain.push(
          `drawtext=textfile=${fileName}:expansion=none:font='DejaVu Sans Bold':fontsize=38:fontcolor=#FACC15:box=1:boxcolor=#0f1220@0.82:boxborderw=18:x=(w-text_w)/2:y=310:enable='between(t,${badge.start},${badge.end})':alpha='if(lt(t,${fadeInEnd}),(t-${badge.start})/0.25,if(gt(t,${fadeOutStart}),(${badge.end}-t)/0.25,1))'`,
        );
      }
    }
    if (captionsAss) {
      videoChain.push('ass=captions.ass');
    }
    // Subtle dynamic channel watermark inside Instagram's top-left safe zone (omitted if no handle configured).
    const cleanWatermark = normalizeUzbekLatin(watermarkHandle ?? '').replace(/[':\\]/g, '').trim();
    if (cleanWatermark) {
      videoChain.push(
        `drawtext=text='${cleanWatermark}':expansion=none:font='DejaVu Sans':fontsize=28:fontcolor=white@0.60:shadowcolor=black@0.65:shadowx=2:shadowy=2:x=64:y=172`,
      );
    }
    const fadeOutStart = Math.max(0, Math.round((total - plan.fadeOutSec) * 1000) / 1000);
    videoChain.push(`fade=t=out:st=${fadeOutStart}:d=${plan.fadeOutSec}`);
    filters.push(`${videoSource}${videoChain.join(',')}[vout]`);
    const videoOut = '[vout]';

    const tracks: string[] = [];
    if (!voice) {
      filters.push(`[ambient]volume=${music ? 0.16 : 1}[bed]`);
      tracks.push('[bed]');
    }
    const musicFadeStart = Math.max(0, Math.round((total - 0.9) * 1000) / 1000);
    if (voice && music) {
      filters.push(`[${clips.length}:a:0]${audio},asetpts=PTS-STARTPTS,apad,atrim=duration=${total},asplit=2[voice][voiceSc]`);
      filters.push(`[${clips.length + 1}:a:0]${audio},asetpts=PTS-STARTPTS,atrim=duration=${total},volume=0.28,afade=t=in:st=0:d=0.4,afade=t=out:st=${musicFadeStart}:d=0.9[musicRaw]`);
      filters.push('[musicRaw][voiceSc]sidechaincompress=threshold=0.04:ratio=6:attack=25:release=280:makeup=1[music]');
      tracks.push('[voice]', '[music]');
    } else if (voice) {
      filters.push(`[${clips.length}:a:0]${audio},asetpts=PTS-STARTPTS,apad,atrim=duration=${total}[voice]`);
      tracks.push('[voice]');
    } else if (music) {
      filters.push(`[${clips.length}:a:0]${audio},asetpts=PTS-STARTPTS,atrim=duration=${total},volume=0.22,afade=t=in:st=0:d=0.4,afade=t=out:st=${musicFadeStart}:d=0.9[music]`);
      tracks.push('[music]');
    }
    if (!voice && canXfade && plan.accent) {
      for (const [i, window] of clipWindows.slice(1).entries()) {
        const duration = plan.accent === 'whoosh' ? 0.18 : 0.11;
        const highpass = plan.accent === 'whoosh' ? 400 : 65;
        const lowpass = plan.accent === 'whoosh' ? 2400 : 300;
        const delay = Math.round((window.start + (xfadeDuration - duration) / 2) * 1000);
        const label = `[accent${i}]`;
        filters.push(`anoisesrc=color=pink:r=48000:d=${duration},${audio},highpass=f=${highpass},lowpass=f=${lowpass},afade=t=in:d=0.02,afade=t=out:st=0.04:d=${duration - 0.04},volume=0.09,adelay=${delay}:all=1${label}`);
        tracks.push(label);
      }
    }
    filters.push(
      tracks.length === 1
        ? `${tracks[0]}alimiter=limit=0.95:level=false:latency=true[aout]`
        : `${tracks.join('')}amix=inputs=${tracks.length}:normalize=0,alimiter=limit=0.95:level=false:latency=true[aout]`,
    );

    await exec('ffmpeg', [
      ...args, '-filter_complex', filters.join(';'), '-map', videoOut, '-map', '[aout]',
      '-t', String(total), '-map_metadata', '-1', '-c:v', 'libx264', '-preset', 'fast',
      '-crf', '23', '-threads', '2', '-pix_fmt', 'yuv420p',
      '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv',
      '-c:a', 'aac', '-b:a', '128k',
      '-movflags', '+faststart', output,
    ], { ...(temporary ? { cwd: temporary } : {}), timeout: 240_000, maxBuffer: 1024 * 1024 });
    await validFile(output);
    return { filename, durationSec: total };
  } catch (error) {
    await rm(output, { force: true });
    throw error;
  } finally {
    if (temporary) await rm(temporary, { recursive: true, force: true });
  }
}

function escapePillXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/**
 * Option C Neon-Cyan rounded pill overlay (matte black translucent bg, #06B6D4 glowing cyan border, bold white text).
 */
export async function renderNeonCyanPillPng(
  rawText: string,
  opts: { fontSize: number; padX: number; height: number },
): Promise<Buffer> {
  const text = normalizeUzbekLatin(rawText).replace(/\s+/g, ' ').trim();
  const estTextWidth = Math.ceil(text.length * opts.fontSize * 0.62);
  const pillW = Math.min(960, Math.max(180, estTextWidth + opts.padX * 2));
  const pillH = opts.height;
  const glowPad = 14;
  const canvasW = pillW + glowPad * 2;
  const canvasH = pillH + glowPad * 2;
  const rx = Math.round(pillH / 2);

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}" viewBox="0 0 ${canvasW} ${canvasH}">
    <defs>
      <filter id="cyanGlow" x="-20%" y="-30%" width="140%" height="160%">
        <feDropShadow dx="0" dy="0" stdDeviation="5" flood-color="#06B6D4" flood-opacity="0.65"/>
      </filter>
    </defs>
    <rect x="${glowPad}" y="${glowPad}" width="${pillW}" height="${pillH}" rx="${rx}"
      fill="#0a0e18" fill-opacity="0.80" stroke="#06B6D4" stroke-width="2.5" filter="url(#cyanGlow)"/>
    <text x="${canvasW / 2}" y="${canvasH / 2 + Math.round(opts.fontSize * 0.35)}"
      text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="${opts.fontSize}"
      font-weight="700" fill="#ffffff">${escapePillXml(text)}</text>
  </svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

/**
 * Dual Instagram-style visual CTA card for the closing 4.5s:
 * - Left: matte dark glass pill with glowing red heart (#EF4444) + bold white 'LIKE'
 * - Right: neon-cyan/blue gradient button (#06B6D4 -> #3B82F6) with white person-plus icon + bold white 'FOLLOW'
 * - Dynamic '@<handle>' pill centered cleanly underneath when provided
 */
export async function renderDualCtaCardPng(handleRaw?: string | null): Promise<Buffer> {
  const cleanHandle = handleRaw?.trim() ? normalizeUzbekLatin(handleRaw).replace(/\s+/g, ' ').trim().slice(0, 40) : '';
  const pad = 22;
  const likeW = 264;
  const followW = 326;
  const gap = 24;
  const btnH = 82;
  const rowW = likeW + gap + followW;
  const canvasW = rowW + pad * 2;
  const handleRowH = cleanHandle ? 60 : 0;
  const canvasH = btnH + handleRowH + pad * 2;

  const likeX = pad;
  const followX = pad + likeW + gap;
  const btnY = pad;
  const btnRx = Math.round(btnH / 2);

  // Glowing red heart icon (24x24 scaled to 34x34) inside left pill
  const heartX = likeX + 46;
  const heartY = btnY + Math.round((btnH - 34) / 2);
  const heartScale = (34 / 24).toFixed(3);

  // White person-plus icon (24x24 scaled to 34x34) inside right button
  const personX = followX + 44;
  const personY = btnY + Math.round((btnH - 34) / 2);
  const personScale = (34 / 24).toFixed(3);

  let handleBlock = '';
  if (cleanHandle) {
    const estW = Math.ceil(cleanHandle.length * 26 * 0.62);
    const hPillW = Math.min(rowW, Math.max(200, estW + 48));
    const hPillH = 44;
    const hPillX = Math.round((canvasW - hPillW) / 2);
    const hPillY = btnY + btnH + 16;
    handleBlock = `
      <rect x="${hPillX}" y="${hPillY}" width="${hPillW}" height="${hPillH}" rx="${Math.round(hPillH / 2)}"
        fill="#0a0e18" fill-opacity="0.82" stroke="#06B6D4" stroke-opacity="0.65" stroke-width="1.8"/>
      <text x="${canvasW / 2}" y="${hPillY + 30}" text-anchor="middle"
        font-family="DejaVu Sans, sans-serif" font-size="25" font-weight="700"
        fill="#e0f7ff">${escapePillXml(cleanHandle)}</text>`;
  }

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}" viewBox="0 0 ${canvasW} ${canvasH}">
    <defs>
      <linearGradient id="followGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#06B6D4"/>
        <stop offset="100%" stop-color="#3B82F6"/>
      </linearGradient>
      <filter id="redGlow" x="-25%" y="-35%" width="150%" height="170%">
        <feDropShadow dx="0" dy="0" stdDeviation="6" flood-color="#EF4444" flood-opacity="0.65"/>
      </filter>
      <filter id="cyanBtnGlow" x="-20%" y="-30%" width="140%" height="160%">
        <feDropShadow dx="0" dy="4" stdDeviation="9" flood-color="#06B6D4" flood-opacity="0.58"/>
      </filter>
      <filter id="glassShadow" x="-20%" y="-30%" width="140%" height="160%">
        <feDropShadow dx="0" dy="6" stdDeviation="8" flood-color="#000000" flood-opacity="0.6"/>
      </filter>
    </defs>

    <!-- Left LIKE matte dark glass pill -->
    <rect x="${likeX}" y="${btnY}" width="${likeW}" height="${btnH}" rx="${btnRx}"
      fill="#0a0e18" fill-opacity="0.88" stroke="#EF4444" stroke-opacity="0.6" stroke-width="2.2" filter="url(#glassShadow)"/>
    <g transform="translate(${heartX},${heartY}) scale(${heartScale})" filter="url(#redGlow)">
      <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
        fill="#EF4444"/>
    </g>
    <text x="${likeX + 102}" y="${btnY + 53}" font-family="DejaVu Sans, sans-serif" font-size="32"
      font-weight="700" letter-spacing="1.5" fill="#ffffff">LIKE</text>

    <!-- Right FOLLOW neon-cyan/blue gradient button -->
    <rect x="${followX}" y="${btnY}" width="${followW}" height="${btnH}" rx="${btnRx}"
      fill="url(#followGrad)" stroke="#ffffff" stroke-opacity="0.35" stroke-width="1.5" filter="url(#cyanBtnGlow)"/>
    <g transform="translate(${personX},${personY}) scale(${personScale})" fill="none" stroke="#ffffff" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round">
      <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/>
      <circle cx="8.5" cy="7" r="4"/>
      <line x1="20" y1="8" x2="20" y2="14"/>
      <line x1="23" y1="11" x2="17" y2="11"/>
    </g>
    <text x="${followX + 98}" y="${btnY + 53}" font-family="DejaVu Sans, sans-serif" font-size="32"
      font-weight="700" letter-spacing="1.5" fill="#ffffff">FOLLOW</text>
    ${handleBlock}
  </svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

const REEL_SVG_ICONS: Record<string, string> = {
  wifi: '<path d="M5 12.55a11 11 0 0 1 14.08 0"/><path d="M1.42 9a16 16 0 0 1 21.16 0"/><path d="M8.53 16.11a6 6 0 0 1 6.95 0"/><circle cx="12" cy="20" r="1.2" fill="currentColor"/>',
  battery: '<rect x="2" y="7" width="16" height="10" rx="2"/><path d="M22 11v2"/><path d="M6 10v4"/><path d="M10 10v4"/>',
  zap: '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  shield: '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  cpu: '<rect x="6" y="6" width="12" height="12" rx="2"/><path d="M9 1v3m6-3v3M9 20v3m6-3v3M1 9h3m-3 6h3m16-6h3m-3 6h3"/>',
  globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18"/><path d="M12 3a13 13 0 0 1 0 18a13 13 0 0 1 0-18"/>',
  refresh: '<path d="M21 12a9 9 0 0 1-15.5 6.3"/><path d="M3 12a9 9 0 0 1 15.5-6.3"/><polyline points="21 3 21 9 15 9"/><polyline points="3 21 3 15 9 15"/>',
  smartphone: '<rect x="6" y="2" width="12" height="20" rx="2"/><circle cx="12" cy="18" r="1" fill="currentColor"/>',
  laptop: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M2 20h20"/>',
  sparkles: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3z"/><path d="M19 3l.8 2.2L22 6l-2.2.8L19 9l-.8-2.2L16 6l2.2-.8L19 3z"/>',
  rocket: '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="M12 15l-3-3a22 22 0 0 1 2-9 22 22 0 0 1 9 2l-3 3"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
  clock: '<circle cx="12" cy="12" r="9"/><polyline points="12 7 12 12 15 15"/>',
  flame: '<path d="M12 2c1 4-2 6-2 10a4 4 0 0 0 8 0c0-4-3-7-6-10z"/><path d="M12 18a2 2 0 0 1-2-2c0-1.5 1-2.5 2-3.5 1 1 2 2 2 3.5a2 2 0 0 1-2 2z"/>',
};

function inlineIconSvg(iconId: string | undefined, x: number, y: number, size: number, color = '#06B6D4'): string {
  const paths = REEL_SVG_ICONS[iconId ?? ''] ?? REEL_SVG_ICONS.sparkles;
  const scale = (size / 24).toFixed(3);
  return `<g transform="translate(${x},${y}) scale(${scale})" fill="none" stroke="${color}" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${paths}</g>`;
}

/**
 * Explosive Opening Hero Hook Card (0.0s–2.8s):
 * Matte dark glass card with cyan-to-violet (#06B6D4 -> #8B5CF6) glowing border,
 * large glowing topic SVG icon on top, and big bold uppercase hookCardTitle.
 */
export async function renderHookHeroCardPng(titleRaw: string, iconId?: string): Promise<Buffer> {
  const clean = normalizeUzbekLatin(titleRaw).replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 44) || 'SMART TECH TIPS';
  const lines = splitHookLines(clean, 18).slice(0, 2);
  const longest = Math.max(...lines.map((l) => l.length));
  const fontSize = longest > 15 ? 46 : 54;
  const cardW = Math.min(940, Math.max(580, Math.ceil(longest * fontSize * 0.64 + 140)));
  const cardH = lines.length > 1 ? 310 : 250;
  const pad = 22;
  const canvasW = cardW + pad * 2;
  const canvasH = cardH + pad * 2;
  const iconCx = canvasW / 2;
  const iconCy = pad + 68;
  const textStartY = pad + 168;

  const textNodes = lines
    .map(
      (line, idx) =>
        `<text x="${canvasW / 2}" y="${textStartY + idx * 62}" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="${fontSize}" font-weight="700" fill="#ffffff">${escapePillXml(line)}</text>`,
    )
    .join('\n');

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}" viewBox="0 0 ${canvasW} ${canvasH}">
    <defs>
      <linearGradient id="heroGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#06B6D4"/>
        <stop offset="100%" stop-color="#8B5CF6"/>
      </linearGradient>
      <filter id="heroGlow" x="-15%" y="-20%" width="130%" height="140%">
        <feDropShadow dx="0" dy="8" stdDeviation="12" flood-color="#000000" flood-opacity="0.62"/>
        <feDropShadow dx="0" dy="0" stdDeviation="7" flood-color="#06B6D4" flood-opacity="0.55"/>
      </filter>
    </defs>
    <rect x="${pad}" y="${pad}" width="${cardW}" height="${cardH}" rx="30"
      fill="#0a0e18" fill-opacity="0.88" stroke="url(#heroGrad)" stroke-width="3.5" filter="url(#heroGlow)"/>
    <circle cx="${iconCx}" cy="${iconCy}" r="42" fill="#06B6D4" fill-opacity="0.16" stroke="url(#heroGrad)" stroke-width="2.5"/>
    ${inlineIconSvg(iconId, iconCx - 24, iconCy - 24, 48, '#22d3ee')}
    ${textNodes}
  </svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

/**
 * Sleek pop-up Key Point Callout Card with left neon icon box and generous auto-width (zero right-border clipping).
 */
export async function renderKeyCalloutCardPng(
  badgeRaw: string,
  titleRaw: string,
  iconId?: string,
): Promise<Buffer> {
  const badge = normalizeUzbekLatin(badgeRaw).replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 14) || 'TIP';
  const title = normalizeUzbekLatin(titleRaw).replace(/\s+/g, ' ').trim().toUpperCase().slice(0, 34);
  const titleFontSize = title.length > 22 ? 32 : title.length > 17 ? 36 : 40;
  const estTextW = Math.max(Math.ceil(title.length * titleFontSize * 0.68), Math.ceil(badge.length * 18));
  const cardW = Math.min(960, Math.max(520, estTextW + 200));
  const cardH = 148;
  const pad = 16;
  const canvasW = cardW + pad * 2;
  const canvasH = cardH + pad * 2;
  const iconBoxX = pad + 22;
  const iconBoxY = pad + 34;
  const textX = pad + 122;

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}" viewBox="0 0 ${canvasW} ${canvasH}">
    <defs>
      <filter id="cardGlow" x="-15%" y="-25%" width="130%" height="150%">
        <feDropShadow dx="0" dy="6" stdDeviation="10" flood-color="#000000" flood-opacity="0.55"/>
        <feDropShadow dx="0" dy="0" stdDeviation="4" flood-color="#06B6D4" flood-opacity="0.48"/>
      </filter>
    </defs>
    <rect x="${pad}" y="${pad}" width="${cardW}" height="${cardH}" rx="24"
      fill="#0a0e18" fill-opacity="0.88" stroke="#06B6D4" stroke-width="2.2" filter="url(#cardGlow)"/>
    <rect x="${iconBoxX}" y="${iconBoxY}" width="80" height="80" rx="18"
      fill="#06B6D4" fill-opacity="0.16" stroke="#06B6D4" stroke-width="2"/>
    ${inlineIconSvg(iconId ?? 'zap', iconBoxX + 18, iconBoxY + 18, 44, '#22d3ee')}
    <text x="${textX}" y="${pad + 58}" font-family="DejaVu Sans, sans-serif" font-size="24"
      font-weight="700" letter-spacing="2" fill="#22d3ee">${escapePillXml(badge)}</text>
    <text x="${textX}" y="${pad + 108}" font-family="DejaVu Sans, sans-serif" font-size="${titleFontSize}"
      font-weight="700" fill="#ffffff">${escapePillXml(title)}</text>
  </svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

function upgradeViralSubtitlesAss(ass: string): string {
  return ass.replace(/^Style:\s*([^,]+),([^,]+),(\d+),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,]*),([^,\r\n]*)/gm,
    (_m, name, font, size, primary, secondary, outlineCol, backCol, _bold, italic, underline, strike, scaleX, scaleY, spacing, angle, borderStyle, _outline, _shadow, alignment, marginL, marginR, _marginV, encoding) => {
      const boostedSize = Math.min(96, Math.max(78, Math.round(Number(size) * 1.2)));
      return `Style: ${name},${font},${boostedSize},${primary},${secondary},${outlineCol},${backCol},-1,${italic},${underline},${strike},${scaleX},${scaleY},${spacing},${angle},${borderStyle},5,4,${alignment},${marginL},${marginR},560,${encoding}`;
    },
  );
}

/**
 * Persistent 2-color bold Title Header (white headerWhite + glowing cyan #06B6D4 headerAccent) centered at y=225.
 * Renders white and accent as two separate <text> elements with an explicit pixel gap so librsvg never merges them.
 */
export async function renderTwoColorHeaderPng(headerWhiteRaw: string, headerAccentRaw: string): Promise<Buffer> {
  const whitePart = normalizeUzbekLatin(headerWhiteRaw).replace(/\s+/g, ' ').trim().slice(0, 22) || 'Smart';
  const accentPart = normalizeUzbekLatin(headerAccentRaw).replace(/\s+/g, ' ').trim().slice(0, 22) || 'Tech Tips';
  const combinedLen = whitePart.length + accentPart.length + 1;
  const fontSize = combinedLen > 24 ? 54 : combinedLen > 18 ? 62 : 70;
  const canvasW = 1020;
  const canvasH = 140;
  const gap = Math.round(fontSize * 0.38);

  const measureTextWidth = async (text: string): Promise<number> => {
    const probeSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}" viewBox="0 0 ${canvasW} ${canvasH}">
      <text x="40" y="92" font-family="DejaVu Sans, sans-serif" font-size="${fontSize}" font-weight="700" fill="#ffffff">${escapePillXml(text)}</text>
    </svg>`;
    try {
      const { info } = await sharp(Buffer.from(probeSvg)).trim().toBuffer({ resolveWithObject: true });
      if (info.width > 0) return info.width;
    } catch {
      /* fallback to character width estimate */
    }
    return Math.ceil(text.length * fontSize * 0.6);
  };

  const [whiteW, accentW] = await Promise.all([measureTextWidth(whitePart), measureTextWidth(accentPart)]);
  const splitX = Math.round((canvasW + whiteW - accentW) / 2);
  const whiteRightX = Math.max(24, splitX - Math.round(gap / 2));
  const accentLeftX = Math.min(canvasW - 24, splitX + Math.round(gap / 2));

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${canvasW}" height="${canvasH}" viewBox="0 0 ${canvasW} ${canvasH}">
    <defs>
      <filter id="accentGlow" x="-15%" y="-25%" width="130%" height="150%">
        <feDropShadow dx="0" dy="0" stdDeviation="6" flood-color="#06B6D4" flood-opacity="0.55"/>
      </filter>
    </defs>
    <text x="${whiteRightX}" y="92" text-anchor="end" font-family="DejaVu Sans, sans-serif" font-size="${fontSize}" font-weight="700" fill="#ffffff">${escapePillXml(whitePart)}</text>
    <text x="${accentLeftX}" y="92" text-anchor="start" font-family="DejaVu Sans, sans-serif" font-size="${fontSize}" font-weight="700" fill="#06B6D4" filter="url(#accentGlow)">${escapePillXml(accentPart)}</text>
  </svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

/**
 * Matte jet-black outer corner mask with 36px rounded inner transparent cutout + subtle cyan rim for 980x620 media frame.
 */
export async function renderRoundedFrameMaskPng(width = 980, height = 620, radius = 36): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <defs>
      <mask id="cutout">
        <rect width="${width}" height="${height}" fill="white"/>
        <rect x="2" y="2" width="${width - 4}" height="${height - 4}" rx="${radius}" ry="${radius}" fill="black"/>
      </mask>
      <linearGradient id="frameRim" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#06B6D4" stop-opacity="0.72"/>
        <stop offset="50%" stop-color="#475569" stop-opacity="0.55"/>
        <stop offset="100%" stop-color="#06B6D4" stop-opacity="0.72"/>
      </linearGradient>
    </defs>
    <rect width="${width}" height="${height}" fill="#000000" mask="url(#cutout)"/>
    <rect x="2" y="2" width="${width - 4}" height="${height - 4}" rx="${radius}" ry="${radius}"
      fill="none" stroke="url(#frameRim)" stroke-width="2"/>
  </svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

/**
 * Full-screen jet-black number-break interstitial (~0.9s): glowing white/cyan circle '( 1 )', '( 2 )', '( 3 )'.
 */
export async function renderNumberBreakPng(stepNumber: number): Promise<Buffer> {
  const label = String(stepNumber);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920" viewBox="0 0 1080 1920">
    <defs>
      <filter id="ringGlow" x="-30%" y="-30%" width="160%" height="160%">
        <feDropShadow dx="0" dy="0" stdDeviation="16" flood-color="#06B6D4" flood-opacity="0.75"/>
      </filter>
    </defs>
    <rect width="1080" height="1920" fill="#000000"/>
    <circle cx="540" cy="860" r="138" fill="#0a0e18" stroke="#06B6D4" stroke-width="6" filter="url(#ringGlow)"/>
    <circle cx="540" cy="860" r="122" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="2"/>
    <text x="540" y="904" text-anchor="middle" font-family="DejaVu Sans, sans-serif" font-size="128" font-weight="700" fill="#ffffff">${escapePillXml(label)}</text>
  </svg>`;

  return sharp(Buffer.from(svg)).png().toBuffer();
}

/**
 * Smooth bottom dark gradient scrim (1080x680) so captions and CTA pop cleanly over full-screen 9:16 video.
 */
async function renderBottomScrimPng(): Promise<Buffer> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="680" viewBox="0 0 1080 680">
    <defs>
      <linearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#000000" stop-opacity="0"/>
        <stop offset="45%" stop-color="#000000" stop-opacity="0.38"/>
        <stop offset="100%" stop-color="#000000" stop-opacity="0.74"/>
      </linearGradient>
    </defs>
    <rect width="1080" height="680" fill="url(#scrim)"/>
  </svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}

/**
 * Full-screen 9:16 fast-cut Informative Reel assembler (up to 16 clips, strict max 80s):
 * - 1080x1920 full-screen cover fill with smooth push-in zoom and crisp 0.12s transitions
 * - Bright studio grade on Host Clips; dark editorial contrast + bottom gradient scrim on B-roll
 * - Exact voice duration match (ends cleanly ~1.0s after narration, zero dead silent tail)
 * - Crisp sharp+SVG overlays only: top-left '@<handle>' pill, glowing '01/02/03' icon callout cards,
 *   viral word-by-word subtitles, 6px cyan progress bar, and closing 4.2s dual LIKE | FOLLOW CTA card
 */
export async function assembleInformativeReel(
  {
    clipNames,
    hostClipIndices,
    voiceName,
    musicLibraryName,
    captionText,
    language = 'en',
    watermarkHandle,
    keyCallouts,
  }: {
    clipNames: string[];
    hostClipIndices?: number[];
    voiceName?: string;
    musicLibraryName?: string;
    captionText?: string;
    language?: 'en' | 'uz';
    watermarkHandle?: string | null;
    headerWhite?: string;
    headerAccent?: string;
    hookCardTitle?: string;
    hookIcon?: string;
    keyCallouts?: Array<{ badge: string; title: string; segmentIndex: number; icon?: string; startSec?: number }>;
  },
  staged = true,
) {
  if (!Array.isArray(clipNames) || clipNames.length < 1 || clipNames.length > 16) {
    throw new Error('Use 1–16 clips for informative Reel');
  }
  const clips = clipNames.map((name) => reelInput(name, 'mp4', staged));
  const voice = voiceName ? reelDownloadPath(voiceName) : undefined;
  const music = musicLibraryName ? await musicLibraryPath(musicLibraryName) : undefined;
  const [clipMeta] = await Promise.all([
    Promise.all(clips.map(reelClip)),
    Promise.all([voice, music].filter((item): item is string => Boolean(item)).map((item) => probeReelAudio(item))),
  ]);

  await mkdir(root, { recursive: true, mode: 0o700 });
  const temporary = await mkdtemp(resolve(root, '.info-'));
  const filename = randomUUID() + '.mp4';
  const output = reelDownloadPath(filename);

  try {
    const narration = voice ? await processReelVoice(voice, temporary) : undefined;
    const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-filter_complex_threads', '2'];
    for (const clip of clips) {
      args.push('-threads', '2', ...localMov, '-i', clip);
    }

    let nextInputIdx = clips.length;
    const voiceIndex = narration ? nextInputIdx++ : undefined;
    if (narration) args.push('-protocol_whitelist', 'file', '-f', 'wav', '-i', narration.wave);
    const musicIndex = music ? nextInputIdx++ : undefined;
    if (music) args.push('-stream_loop', '-1', ...localMp3Input, '-i', music);
    const silentIndex = !narration && !music ? nextInputIdx++ : undefined;
    if (silentIndex !== undefined) {
      args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
    }

    const scrimPng = await renderBottomScrimPng();
    const scrimPath = resolve(temporary, 'bottom-scrim.png');
    await writeFile(scrimPath, scrimPng, { mode: 0o600 });
    const scrimIdx = nextInputIdx++;
    args.push('-i', scrimPath);

    const cleanHandle = watermarkHandle?.trim() ? normalizeUzbekLatin(watermarkHandle).slice(0, 40) : '';
    let handlePillIdx: number | undefined;
    if (cleanHandle) {
      const pillPng = await renderNeonCyanPillPng(cleanHandle, { fontSize: 28, padX: 26, height: 56 });
      const pillPath = resolve(temporary, 'handle-pill.png');
      await writeFile(pillPath, pillPng, { mode: 0o600 });
      handlePillIdx = nextInputIdx++;
      args.push('-i', pillPath);
    }

    const ctaPng = await renderDualCtaCardPng(cleanHandle);
    const ctaPath = resolve(temporary, 'cta-card.png');
    await writeFile(ctaPath, ctaPng, { mode: 0o600 });
    const ctaPillIdx = nextInputIdx++;
    args.push('-i', ctaPath);

    const barPng = await sharp({
      create: { width: 1080, height: 6, channels: 4, background: { r: 6, g: 182, b: 212, alpha: 0.95 } },
    }).png().toBuffer();
    const barPath = resolve(temporary, 'progress-bar.png');
    await writeFile(barPath, barPng, { mode: 0o600 });
    const progressBarIdx = nextInputIdx++;
    args.push('-i', barPath);

    // Glowing '01' / '02' / '03' icon callout cards popping in at the proportional start of Tip 1, Tip 2, Tip 3
    const calloutInputs: Array<{ inputIdx: number; startSec?: number; defaultFrac: number }> = [];
    const defaultFracs = [0.16, 0.44, 0.70];
    const activeCallouts = Array.isArray(keyCallouts) ? keyCallouts.slice(0, 3) : [];
    for (let n = 0; n < activeCallouts.length; n += 1) {
      const item = activeCallouts[n];
      if (!item?.title?.trim()) continue;
      const cardPng = await renderKeyCalloutCardPng(item.badge || `0${n + 1}`, item.title, item.icon);
      const cardPath = resolve(temporary, `callout-${n + 1}.png`);
      await writeFile(cardPath, cardPng, { mode: 0o600 });
      calloutInputs.push({
        inputIdx: nextInputIdx++,
        startSec: typeof item.startSec === 'number' && Number.isFinite(item.startSec) ? item.startSec : undefined,
        defaultFrac: defaultFracs[n] ?? 0.2 + n * 0.25,
      });
      args.push('-i', cardPath);
    }

    // Full-screen 1080x1920 cover-fill video stream with smooth subtle push-in zoom & crisp 0.12s transitions
    const xfadeDur = 0.12;
    const transitions = ['smoothleft', 'zoomin', 'dissolve'] as const;
    const segDurations = clipMeta.map(({ seconds }) => Math.min(15.0, Math.max(2.0, Math.round(seconds * 1000) / 1000)));
    const filters: string[] = [];

    const hostClipSet = new Set<number>(Array.isArray(hostClipIndices) ? hostClipIndices : []);
    for (let i = 0; i < clips.length; i += 1) {
      const dur = segDurations[i];
      const isHostClip = hostClipSet.has(i);
      const clipGrade = isHostClip
        ? 'eq=brightness=0.05:contrast=1.06:saturation=1.04,unsharp=5:5:0.4'
        : 'eq=brightness=-0.06:contrast=1.12:saturation=0.94';
      const pushZoom =
        `scale=1080:1920:force_original_aspect_ratio=increase:out_color_matrix=bt709:out_range=tv,` +
        `crop=1080:1920:(iw-1080)/2:(ih-1920)/2,` +
        `fps=30,settb=1/30,format=yuv420p,` +
        `scale='trunc(1080*(1+0.06*min(t/${dur.toFixed(2)},1))/2)*2':'trunc(1920*(1+0.06*min(t/${dur.toFixed(2)},1))/2)*2':eval=frame,` +
        `crop=1080:1920:(iw-1080)/2:(ih-1920)/2,setsar=1,${clipGrade}`;
      filters.push(`[${i}:v:0]trim=0:${dur},setpts=PTS-STARTPTS,${pushZoom}[v${i}]`);
    }

    let videoLabel = '[v0]';
    let rawTotal = segDurations[0];
    if (clips.length > 1) {
      for (let i = 1; i < clips.length; i += 1) {
        const offset = Math.max(0.2, Math.round((rawTotal - xfadeDur) * 1000) / 1000);
        const tr = transitions[(i - 1) % transitions.length];
        const nextLabel = i === clips.length - 1 ? '[vxf]' : `[vx${i}]`;
        filters.push(
          `${videoLabel}[v${i}]xfade=transition=${tr}:duration=${xfadeDur}:offset=${offset}${nextLabel}`,
        );
        videoLabel = nextLabel;
        rawTotal = Math.round((offset + segDurations[i]) * 1000) / 1000;
      }
    }

    // Exact voice duration match (capped strictly <= 80.0s, zero dead silent tail)
    const desiredTotal = narration
      ? Math.min(80.0, Math.round((narration.seconds + 1.0) * 1000) / 1000)
      : Math.min(80.0, rawTotal);
    const stretch = desiredTotal > rawTotal && rawTotal > 0
      ? Math.min(MAX_REEL_STRETCH, desiredTotal / rawTotal)
      : 1;
    const total = Math.min(80.0, Math.round(Math.min(desiredTotal, rawTotal * stretch) * 1000) / 1000);

    const retime = stretch > 1 ? `settb=AVTB,setpts=${stretch.toFixed(4)}*(PTS-STARTPTS),fps=30` : 'null';
    filters.push(
      `${videoLabel}${retime}[vfull]`,
      `[vfull][${scrimIdx}:v]overlay=0:1240:repeatlast=1:format=auto[vscrim]`,
    );

    let currentVideo = '[vscrim]';

    // Persistent top-left Option C neon-cyan '@<handle>' pill (x=56, y=140)
    if (handlePillIdx !== undefined) {
      filters.push(`${currentVideo}[${handlePillIdx}:v]overlay=56:140:repeatlast=1:format=auto[vhandle]`);
      currentVideo = '[vhandle]';
    }

    // 6px glowing cyan retention progress bar advancing smoothly 0% -> 100%
    filters.push(
      `${currentVideo}[${progressBarIdx}:v]overlay=x='-W+(W*t/${Math.max(1, total).toFixed(2)})':y=96:repeatlast=1:format=auto[vbar]`,
    );
    currentVideo = '[vbar]';

    // Glowing '01' / '02' / '03' icon callout cards popping in for ~3.2s at Tip 1, Tip 2, Tip 3
    const ctaStart = Math.max(0, Math.round((total - 4.2) * 1000) / 1000);
    for (let i = 0; i < calloutInputs.length; i += 1) {
      const c = calloutInputs[i];
      const start = Math.round(Math.max(2.6, c.startSec ?? c.defaultFrac * total) * 1000) / 1000;
      const end = Math.round(Math.min(ctaStart - 0.4, start + 3.2) * 1000) / 1000;
      if (end - start < 0.8) continue;
      const nextLabel = `[vcall${i}]`;
      filters.push(
        `${currentVideo}[${c.inputIdx}:v]overlay=(W-w)/2:260:repeatlast=1:format=auto:enable='between(t,${start.toFixed(2)},${end.toFixed(2)})'${nextLabel}`,
      );
      currentVideo = nextLabel;
    }

    // Closing dual LIKE / FOLLOW CTA card with smooth crisp 0.35s fade-in during the final 4.2s (synced to host_outro)
    const ctaY = cleanHandle ? 1495 : 1540;
    filters.push(
      `[${ctaPillIdx}:v]loop=loop=-1:size=1:start=0,fps=30,format=rgba,fade=t=in:st=0:d=0.35:alpha=1,setpts=PTS-STARTPTS+${ctaStart.toFixed(2)}/TB[ctaFade]`,
      `${currentVideo}[ctaFade]overlay=(W-w)/2:${ctaY}:shortest=1:format=auto:enable='gte(t,${ctaStart.toFixed(2)})'[vcta]`,
    );
    currentVideo = '[vcta]';

    // Big bold viral word-by-word subtitles on pure-black zone below the rounded card (~y=1240–1380)
    if (narration) {
      const captionsAss = await buildReelCaptionsAss(
        narration.wave,
        narration.seconds,
        captionText,
        temporary,
        language,
      );
      if (captionsAss) {
        await writeFile(resolve(temporary, 'captions.ass'), upgradeViralSubtitlesAss(captionsAss), { mode: 0o600 });
        filters.push(`${currentVideo}ass=captions.ass[vout]`);
      } else {
        filters.push(`${currentVideo}null[vout]`);
      }
    } else {
      filters.push(`${currentVideo}null[vout]`);
    }

    const fadeOutStart = Math.max(0.4, Math.round((total - 0.8) * 1000) / 1000);
    if (voiceIndex !== undefined && musicIndex !== undefined) {
      filters.push(
        `[${voiceIndex}:a:0]apad=whole_dur=${total},atrim=0:${total},asetpts=PTS-STARTPTS,asplit=2[voiceMix][voiceSc]`,
        `[${musicIndex}:a:0]atrim=0:${total},asetpts=PTS-STARTPTS,volume=0.22,afade=t=in:st=0:d=0.35,afade=t=out:st=${fadeOutStart}:d=0.8[musicBase]`,
        `[musicBase][voiceSc]sidechaincompress=threshold=0.03:ratio=5:attack=25:release=260[musicDuck]`,
        `[voiceMix][musicDuck]amix=inputs=2:normalize=0,alimiter=limit=0.95:level=false:latency=true[aout]`,
      );
    } else if (voiceIndex !== undefined) {
      filters.push(
        `[${voiceIndex}:a:0]apad=whole_dur=${total},atrim=0:${total},asetpts=PTS-STARTPTS,alimiter=limit=0.95:level=false:latency=true[aout]`,
      );
    } else if (musicIndex !== undefined) {
      filters.push(
        `[${musicIndex}:a:0]atrim=0:${total},asetpts=PTS-STARTPTS,loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=in:st=0:d=0.3,afade=t=out:st=${fadeOutStart}:d=0.8,alimiter=limit=0.95:level=false:latency=true[aout]`,
      );
    } else {
      filters.push(`[${silentIndex}:a:0]atrim=0:${total},asetpts=PTS-STARTPTS[aout]`);
    }

    await exec(
      'ffmpeg',
      [
        ...args,
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[vout]',
        '-map',
        '[aout]',
        '-t',
        String(total),
        '-map_metadata',
        '-1',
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
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-colorspace',
        'bt709',
        '-color_range',
        'tv',
        '-c:a',
        'aac',
        '-b:a',
        '128k',
        '-movflags',
        '+faststart',
        output,
      ],
      { cwd: temporary, timeout: 300_000, maxBuffer: 1024 * 1024 },
    );
    await validFile(output);
    return { filename, durationSec: total };
  } catch (error) {
    await rm(output, { force: true });
    throw error;
  } finally {
    if (temporary) await rm(temporary, { recursive: true, force: true });
  }
}

/**
 * Fast music-driven "Pro Edit" Reel assembler:
 * - 6 × 2.0s clips (~11.3–12s total) with smooth 1.0 -> 1.10 push-in zoom
 * - Punchy 0.14s alternating transitions (fadewhite flash-cut, zoomin, slideleft)
 * - Unified crisp dark-cinematic grade (eq + vignette + unsharp)
 * - 4 BIG minimalist bold white center-screen beats (no grey boxes, no bottom subtitles)
 * - Full-volume trend music normalized to -14 LUFS (starting at 12s if track > 30s)
 */
export async function assembleProEditReel(
  {
    clipNames,
    editBeats,
    musicLibraryName,
    watermarkHandle,
  }: {
    clipNames: string[];
    editBeats: string[];
    musicLibraryName?: string;
    watermarkHandle?: string | null;
  },
  staged = true,
) {
  if (!Array.isArray(clipNames) || clipNames.length < 1 || clipNames.length > 8) {
    throw new Error('Use 1–8 clips for Pro Edit');
  }
  const clips = clipNames.map((name) => reelInput(name, 'mp4', staged));
  const music = musicLibraryName ? await musicLibraryPath(musicLibraryName) : undefined;
  const [clipMeta] = await Promise.all([
    Promise.all(clips.map(reelClip)),
    music ? probeReelAudio(music) : Promise.resolve(undefined),
  ]);
  const musicDuration = music ? await duration(music).catch(() => 0) : 0;

  await mkdir(root, { recursive: true, mode: 0o700 });
  const temporary = await mkdtemp(resolve(root, '.proedit-'));
  const filename = randomUUID() + '.mp4';
  const output = reelDownloadPath(filename);

  try {
    const args = ['-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-filter_complex_threads', '2'];
    for (const clip of clips) {
      args.push('-threads', '2', ...localMov, '-i', clip);
    }
    const musicIndex = clips.length;
    if (music) {
      const musicStart = musicDuration > 30 ? '12' : '0';
      if (musicStart !== '0') args.push('-ss', musicStart);
      args.push('-stream_loop', '-1', ...localMp3Input, '-i', music);
    } else {
      args.push('-f', 'lavfi', '-i', 'anullsrc=channel_layout=stereo:sample_rate=44100');
    }

    const segDurations = clipMeta.map(({ seconds }) => Math.min(2.0, Math.max(1.2, Math.round(seconds * 1000) / 1000)));
    const xfadeDur = 0.14;
    const transitions = ['fadewhite', 'zoomin', 'slideleft'] as const;
    const filters: string[] = [];

    for (let i = 0; i < clips.length; i += 1) {
      const dur = segDurations[i];
      const pushZoom =
        `scale=1080:1920:force_original_aspect_ratio=increase,` +
        `crop=1080:1920:(iw-1080)/2:(ih-1920)/2,` +
        `fps=30,settb=1/30,format=yuv420p,` +
        `scale='trunc(1080*(1+0.10*min(t/${dur.toFixed(2)},1))/2)*2':'trunc(1920*(1+0.10*min(t/${dur.toFixed(2)},1))/2)*2':eval=frame,` +
        `crop=1080:1920:(iw-1080)/2:(ih-1920)/2,setsar=1`;
      filters.push(`[${i}:v:0]trim=0:${dur},setpts=PTS-STARTPTS,${pushZoom}[v${i}]`);
    }

    let videoLabel = '[v0]';
    let total = segDurations[0];
    if (clips.length > 1) {
      for (let i = 1; i < clips.length; i += 1) {
        const offset = Math.max(0.2, Math.round((total - xfadeDur) * 1000) / 1000);
        const tr = transitions[(i - 1) % transitions.length];
        const nextLabel = i === clips.length - 1 ? '[vxf]' : `[vx${i}]`;
        filters.push(
          `${videoLabel}[v${i}]xfade=transition=${tr}:duration=${xfadeDur}:offset=${offset}${nextLabel}`,
        );
        videoLabel = nextLabel;
        total = Math.round((offset + segDurations[i]) * 1000) / 1000;
      }
    }

    // Unified dark cinematic color grade + crisp sharpening
    const videoChain: string[] = [
      'eq=brightness=-0.08:contrast=1.18:saturation=0.90',
      'vignette=PI/4.5',
      'unsharp=5:5:0.6',
    ];

    // 4 BIG clean bold minimalist center-screen beats (NO grey pill boxes, NO bottom subtitles)
    const cleanBeats = (editBeats ?? [])
      .map((b) => normalizeUzbekLatin(b).replace(/\s+/g, ' ').trim().toUpperCase())
      .filter(Boolean)
      .slice(0, 4);
    if (cleanBeats.length > 0) {
      const slot = total / cleanBeats.length;
      for (let i = 0; i < cleanBeats.length; i += 1) {
        const start = Math.round((i * slot + 0.12) * 1000) / 1000;
        const end = Math.round(((i + 1) * slot - 0.12) * 1000) / 1000;
        if (end - start < 0.4) continue;
        const lines = splitHookLines(cleanBeats[i], 14).slice(0, 2);
        const fontSize = Math.max(...lines.map((l) => l.length)) > 12 ? 76 : 84;
        const fadeIn = 0.2;
        const fadeOut = 0.2;
        const alphaExpr = `if(lt(t,${(start + fadeIn).toFixed(3)}),(t-${start.toFixed(3)})/${fadeIn},if(gt(t,${(end - fadeOut).toFixed(3)}),(${end.toFixed(3)}-t)/${fadeOut},1))`;
        for (let lineIdx = 0; lineIdx < lines.length; lineIdx += 1) {
          const beatFile = `beat-${i}-${lineIdx}.txt`;
          await writeFile(resolve(temporary, beatFile), lines[lineIdx], { mode: 0o600 });
          const yExpr =
            lines.length === 1
              ? '(h-text_h)/2'
              : lineIdx === 0
                ? '(h-text_h)/2-52'
                : '(h-text_h)/2+52';
          videoChain.push(
            `drawtext=textfile=${beatFile}:expansion=none:font='DejaVu Sans Bold':fontsize=${fontSize}:fontcolor=white:shadowcolor=black@0.85:shadowx=0:shadowy=6:x=(w-text_w)/2:y=${yExpr}:enable='between(t,${start.toFixed(3)},${end.toFixed(3)})':alpha='${alphaExpr}'`,
          );
        }
      }
    }

    // Subtle dynamic @handle watermark near bottom
    const cleanHandle = watermarkHandle?.trim() ? normalizeUzbekLatin(watermarkHandle).slice(0, 40) : '';
    if (cleanHandle) {
      await writeFile(resolve(temporary, 'watermark.txt'), cleanHandle, { mode: 0o600 });
      videoChain.push(
        `drawtext=textfile=watermark.txt:expansion=none:font='DejaVu Sans':fontsize=28:fontcolor=white@0.65:shadowcolor=black@0.75:shadowx=0:shadowy=2:x=(w-text_w)/2:y=h-120`,
      );
    }

    filters.push(`${videoLabel}${videoChain.join(',')}[vout]`);

    const fadeOutStart = Math.max(0.4, Math.round((total - 0.6) * 1000) / 1000);
    if (music) {
      filters.push(
        `[${musicIndex}:a:0]atrim=0:${total},asetpts=PTS-STARTPTS,loudnorm=I=-14:TP=-1.5:LRA=11,afade=t=in:st=0:d=0.25,afade=t=out:st=${fadeOutStart}:d=0.6,alimiter=limit=0.95:level=false:latency=true[aout]`,
      );
    } else {
      filters.push(`[${musicIndex}:a:0]atrim=0:${total},asetpts=PTS-STARTPTS[aout]`);
    }

    await exec(
      'ffmpeg',
      [
        ...args,
        '-filter_complex',
        filters.join(';'),
        '-map',
        '[vout]',
        '-map',
        '[aout]',
        '-t',
        String(total),
        '-map_metadata',
        '-1',
        '-c:v',
        'libx264',
        '-preset',
        'fast',
        '-crf',
        '22',
        '-threads',
        '2',
        '-pix_fmt',
        'yuv420p',
        '-color_primaries',
        'bt709',
        '-color_trc',
        'bt709',
        '-colorspace',
        'bt709',
        '-color_range',
        'tv',
        '-c:a',
        'aac',
        '-b:a',
        '160k',
        '-movflags',
        '+faststart',
        output,
      ],
      { cwd: temporary, timeout: 240_000, maxBuffer: 1024 * 1024 },
    );
    await validFile(output);
    return { filename, durationSec: total };
  } catch (error) {
    await rm(output, { force: true });
    throw error;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}

export class RemixInputError extends Error {}

export type RemixInput = {
  clipName: string;
  srtName?: string;
  musicName?: string;
  layout?: 'crop' | 'blur';
  coldOpenStartSec?: number;
  coldOpenDurationSec?: number;
  watermark?: string;
};

type RemixStaging = { clip?: boolean; srt?: boolean; music?: boolean };

function remixFile(name: string, extension: 'mp4' | 'srt' | 'mp3', staged: boolean) {
  if (staged) return reelInput(name, extension, true);
  const filename = file(name, extension);
  return extension === 'mp4' ? [filename, reelInput(name, extension, false)] : [filename];
}

async function remixPath(name: string, extension: 'mp4' | 'srt' | 'mp3', staged: boolean, maxBytes: number) {
  try {
    const candidate = remixFile(name, extension, staged);
    if (typeof candidate === 'string') {
      await validFile(candidate, maxBytes);
      return candidate;
    }
    for (const path of candidate) {
      try {
        await validFile(path, maxBytes);
        return path;
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      }
    }
  } catch {
    throw new RemixInputError(`Yaroqli ${extension.toUpperCase()} fayl tanlang yoki fayl hajmini tekshiring.`);
  }
  throw new RemixInputError(`${extension.toUpperCase()} fayli topilmadi.`);
}

function remixColdOpen(start?: number, length?: number) {
  if (start === undefined && length === undefined) return undefined;
  if (typeof start !== 'number' || typeof length !== 'number' ||
    !Number.isFinite(start) || !Number.isFinite(length) || start < 0 || start > 180 || length < 2 || length > 4)
    throw new RemixInputError('Cold Open uchun boshlanish va 2–4 soniya davomiylik kiriting.');
  return { start, length };
}

export async function remixRealVideo(input: RemixInput, staged: RemixStaging = {}) {
  const layout = input.layout ?? 'crop';
  if (layout !== 'crop' && layout !== 'blur') throw new RemixInputError('Kadr uslubini tekshiring.');
  const coldOpen = remixColdOpen(input.coldOpenStartSec, input.coldOpenDurationSec);
  if (input.watermark !== undefined && (typeof input.watermark !== 'string' ||
    input.watermark.length > 48 || /[\p{C}\p{Zl}\p{Zp}]/u.test(input.watermark)))
    throw new RemixInputError('Suv belgisi ko‘pi bilan 48 belgili bitta qator bo‘lishi kerak.');
  const watermark = input.watermark?.trim();

  const [clip, srt, music] = await Promise.all([
    remixPath(input.clipName, 'mp4', Boolean(staged.clip), 512 * 1024 ** 2),
    input.srtName === undefined ? undefined : remixPath(input.srtName, 'srt', Boolean(staged.srt), 256 * 1024),
    input.musicName === undefined ? undefined : remixPath(input.musicName, 'mp3', Boolean(staged.music), 30 * 1024 ** 2),
  ]);
  if (music) {
    await probeReelAudio(music, 30 * 1024 ** 2).catch(() => {
      throw new RemixInputError('Yaroqli MP3 musiqa fayli tanlang.');
    });
  }
  const meta = await probeReelVideo(clip).catch(() => {
    throw new RemixInputError('Yaroqli MP4 video tanlang.');
  });
  const seconds = Number.isFinite(meta.videoDuration) ? meta.videoDuration : meta.seconds;
  if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 180)
    throw new RemixInputError('Video davomiyligi 180 soniyadan oshmasligi kerak.');
  if (coldOpen && coldOpen.start + coldOpen.length > seconds)
    throw new RemixInputError('Cold Open tanlangan video davomiyligidan chiqib ketdi.');

  let captions: string | undefined;
  if (srt) {
    try {
      const text = new TextDecoder('utf-8', { fatal: true }).decode(await readFile(srt));
      const cues = importSubtitles(text, seconds);
      if (!cues.length) throw new Error('No subtitle cues');
      captions = exportSubtitles(cues, 'srt');
    } catch {
      throw new RemixInputError('Video vaqtiga mos UTF-8 SRT subtitr yuklang.');
    }
  }

  const total = seconds + (coldOpen?.length ?? 0);
  const filename = randomUUID() + '.mp4';
  const output = reelDownloadPath(filename);
  const fill = 'scale=1080:1920:force_original_aspect_ratio=increase:force_divisible_by=2,crop=1080:1920,setsar=1';
  const filters = layout === 'crop'
    ? [`[0:v:0]${fill}[frame]`]
    : [
      '[0:v:0]split=2[foreground][background]',
      `[background]${fill},boxblur=luma_radius=24:luma_power=2[blurred]`,
      '[foreground]scale=1080:1920:force_original_aspect_ratio=decrease:force_divisible_by=2,setsar=1[sharp]',
      '[blurred][sharp]overlay=(W-w)/2:(H-h)/2[frame]',
    ];

  // Render captions on the source timeline before trimming the replayed hook.
  // FFmpeg only sees fixed asset names, and drawtext reads its text literally.
  const overlays = [
    captions && "subtitles=captions.srt:force_style='FontName=DejaVu Sans,FontSize=18,Bold=1,PrimaryColour=&H00FFFFFF,OutlineColour=&H00000000,Outline=2,Alignment=2,MarginV=52'",
    watermark && "drawtext=textfile=watermark.txt:expansion=none:font='DejaVu Sans':fontsize=32:fontcolor=white@0.84:box=1:boxcolor=black@0.45:boxborderw=14:x=62:y=124",
  ].filter(Boolean);
  filters.push('[frame]setpts=PTS-STARTPTS,fps=30,format=yuv420p' +
    (overlays.length ? ',' + overlays.join(',') : '') + '[framed]');
  filters.push(meta.hasAudio
    ? `[0:a:0]${reelAudio},asetpts=PTS-STARTPTS,apad,atrim=duration=${seconds}[speech]`
    : `anullsrc=r=48000:cl=stereo,atrim=duration=${seconds}[speech]`);
  if (coldOpen) {
    filters.push(
      '[framed]split=2[mainv][hookv]', '[speech]asplit=2[maina][hooka]',
      `[hookv]trim=start=${coldOpen.start}:duration=${coldOpen.length},setpts=PTS-STARTPTS[preV]`,
      `[hooka]atrim=start=${coldOpen.start}:duration=${coldOpen.length},asetpts=PTS-STARTPTS[preA]`,
      '[preV][preA][mainv][maina]concat=n=2:v=1:a=1[finalv][finala]',
    );
  }
  const videoLabel = coldOpen ? '[finalv]' : '[framed]';
  const audioLabel = coldOpen ? '[finala]' : '[speech]';
  if (music) {
    const fade = Math.min(1.5, total);
    filters.push(
      `[1:a:0]${reelAudio},asetpts=PTS-STARTPTS,atrim=duration=${total},volume=0.14,afade=t=out:st=${total - fade}:d=${fade}[backgroundMusic]`,
      `${audioLabel}[backgroundMusic]amix=inputs=2:normalize=0,alimiter=limit=0.95:level=false:latency=true[mixed]`,
    );
  }

  await mkdir(root, { recursive: true, mode: 0o700 });
  const temporary = await mkdtemp(resolve(root, '.remix-'));
  try {
    if (captions) await writeFile(resolve(temporary, 'captions.srt'), captions, { mode: 0o600 });
    if (watermark) await writeFile(resolve(temporary, 'watermark.txt'), watermark, { mode: 0o600 });
    await exec('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-nostdin', '-n', '-filter_complex_threads', '2',
      '-threads', '2', ...localMov, '-i', clip,
      ...(music ? ['-stream_loop', '-1', ...localMp3Input, '-i', music] : []),
      '-filter_complex', filters.join(';'), '-map', videoLabel, '-map', music ? '[mixed]' : audioLabel,
      '-t', String(total), '-map_metadata', '-1', '-c:v', 'libx264', '-preset', 'fast',
      '-crf', '23', '-threads', '2', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k',
      '-movflags', '+faststart', output,
    ], { cwd: temporary, timeout: 300_000, maxBuffer: 1024 * 1024 });
    await validFile(output);
    return { filename, durationSec: total };
  } catch (error) {
    await rm(output, { force: true });
    throw error;
  } finally {
    await rm(temporary, { recursive: true, force: true });
  }
}
