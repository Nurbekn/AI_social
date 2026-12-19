import { execFile, spawn } from 'node:child_process';
import { lstat, readFile, writeFile } from 'node:fs/promises';
import { basename, resolve } from 'node:path';
import { promisify } from 'node:util';
import { ServiceUnavailableException } from '@nestjs/common';
import {
  exportSubtitles,
  invalid,
  type Captions,
  type video,
} from './studio-spec';

const exec = promisify(execFile);
export const mediaLimit = 512 * 1024 ** 2;
export const studioRoot = resolve('storage/studio');
export const uploadRoot = resolve(studioRoot, 'uploads');
export const inboxRoot = resolve(studioRoot, 'inbox');
export const stagedRoot = resolve(studioRoot, 'staging');
export const audioRoot = resolve(studioRoot, 'audio');
const mov = ['-f', 'mov', '-enable_drefs', '0', '-protocol_whitelist', 'file'];
const sizes = {
  vertical: [1080, 1920],
  square: [1080, 1080],
  horizontal: [1920, 1080],
};

export async function toolAvailable(command: 'ffmpeg' | 'ffprobe') {
  return exec(command, ['-version'], { timeout: 3000, maxBuffer: 65536 }).then(
    () => true,
    () => false,
  );
}

export async function localFile(path: string, limit = mediaLimit) {
  const stat = await lstat(path).catch(() => null);
  if (!stat?.isFile() || !stat.size || stat.size > limit)
    invalid('Media file missing or exceeds the size limit');
  return stat;
}

export async function probe(path: string, format: 'mov' | 'mp3' | 'wav' = 'mov', audioOnly = format !== 'mov') {
  await localFile(path);
  const { stdout } = await exec(
    'ffprobe',
    [
      '-v',
      'error',
      '-protocol_whitelist',
      'file',
      '-f',
      format,
      ...(format === 'mov' ? ['-enable_drefs', '0'] : []),
      '-show_entries',
      'format=duration:stream=index,codec_type,codec_name,width,height',
      '-of',
      'json',
      path,
    ],
    { timeout: 15000, maxBuffer: 65536 },
  ).catch((error: NodeJS.ErrnoException) => {
    if (error.code === 'ENOENT')
      throw new ServiceUnavailableException(
        'Install ffprobe and restart the backend',
      );
    return invalid('FFprobe could not read this media file');
  });
  const data = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: {
      codec_type: string;
      codec_name?: string;
      width?: number;
      height?: number;
    }[];
  };
  const duration = Number(data.format?.duration);
  const stream = data.streams?.find((item) => item.codec_type === 'video');
  const audioTracks =
    data.streams?.filter((item) => item.codec_type === 'audio').length ?? 0;
  if (!Number.isFinite(duration) || duration <= 0 || duration > 14400)
    invalid('Media must have a known duration of up to four hours');
  if (
    !audioOnly &&
    (!stream?.width ||
      !stream.height ||
      stream.width * stream.height > 4096 ** 2)
  )
    invalid('Missing video stream or unsupported dimensions');
  if (audioOnly && !audioTracks)
    invalid('Missing audio stream');
  return {
    duration,
    width: stream?.width ?? 0,
    height: stream?.height ?? 0,
    audioTracks,
    videoCodec: stream?.codec_name ?? null,
  };
}

export async function podcastVideo(input: string, output: string, format: 'mov' | 'mp3' | 'wav') {
  const { duration } = await probe(input, format, true);
  if (duration > 3600) invalid('Audio podcasts must be one hour or shorter');
  try {
    await exec('ffmpeg', [
      '-hide_banner', '-loglevel', 'error', '-nostdin', '-n',
      '-protocol_whitelist', 'file', '-f', format,
      ...(format === 'mov' ? ['-enable_drefs', '0'] : []), '-i', input,
      '-filter_complex_threads', '2',
      '-filter_complex', '[0:a:0]showwaves=s=180x320:mode=line:rate=10:colors=0xA78BFA,format=yuv420p[v]',
      '-map', '[v]', '-map', '0:a:0', '-t', String(duration),
      '-c:v', 'libx264', '-preset', 'ultrafast', '-threads', '2',
      '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '96k', '-movflags', '+faststart',
      output,
    ], { timeout: 120000, maxBuffer: 65536 });
  } catch {
    invalid('Could not prepare podcast audio. Check the file and local FFmpeg installation.');
  }
}

export function outputCaptions(spec: ReturnType<typeof video>): Captions {
  const source =
    spec.subtitles === 'translated' ? spec.translation : spec.transcript;
  let offset = 0;
  return spec.cuts.flatMap((cut) => {
    const result = source
      .filter((cue) => cue.start < cut.end && cue.end > cut.start)
      .map((cue) => ({
        ...cue,
        start: offset + Math.max(cue.start, cut.start) - cut.start,
        end: offset + Math.min(cue.end, cut.end) - cut.start,
      }));
    offset += cut.end - cut.start;
    return result;
  });
}

async function ffmpeg(
  args: string[],
  cwd: string,
  signal: AbortSignal,
  progress: (seconds: number) => void,
) {
  signal.throwIfAborted();
  await new Promise<void>((done, fail) => {
    const child = spawn(
      'ffmpeg',
      [
        '-hide_banner',
        '-loglevel',
        'error',
        '-nostdin',
        '-n',
        '-filter_threads',
        '2',
        '-filter_complex_threads',
        '2',
        '-progress',
        'pipe:1',
        ...args,
      ],
      { cwd, stdio: ['ignore', 'pipe', 'pipe'] },
    );
    let buffer = '';
    let errorTail = '';
    const abort = () => child.kill('SIGKILL');
    const timer = setTimeout(abort, 240000);
    signal.addEventListener('abort', abort, { once: true });
    child.stdout.setEncoding('utf8').on('data', (chunk: string) => {
      buffer += chunk;
      const lines = buffer.split('\n');
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const match = /^out_time_us=(\d+)$/.exec(line);
        if (match) progress(Number(match[1]) / 1000000);
      }
    });
    child.stderr.setEncoding('utf8').on('data', (chunk: string) => {
      errorTail = (errorTail + chunk).slice(-4096);
    });
    child.on('error', (error: NodeJS.ErrnoException) =>
      fail(
        new Error(
          error.code === 'ENOENT'
            ? 'Install FFmpeg and restart the backend'
            : 'Could not start FFmpeg',
        ),
      ),
    );
    child.on('close', (code) => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      if (code === 0) done();
      else
        fail(
          new Error(
            signal.aborted
              ? 'Rendering cancelled'
              : /No space left/i.test(errorTail)
                ? 'Insufficient disk space for video'
                : 'FFmpeg export failed. Check input media, libx264, libass and fonts.',
          ),
        );
    });
  });
}

export async function renderVideo(
  directory: string,
  source: { path: string; audioTracks: number; still?: boolean },
  spec: ReturnType<typeof video>,
  stills: Map<string, string>,
  signal: AbortSignal,
  report: (fraction: number) => void,
) {
  const [width, height] = sizes[spec.format];
  const duration = spec.cuts.reduce((sum, cut) => sum + cut.end - cut.start, 0);
  const filters: string[] = [];
  const args: string[] = [];
  const original = spec.audio === 'original' && source.audioTracks > 0;
  let nextInput = spec.cuts.length;
  const silentInputs = new Map<number, number>();
  spec.cuts.forEach((cut, index) => {
    const length = (cut.end - cut.start).toFixed(3);
    const image = cut.imageId ? stills.get(cut.imageId) : undefined;
    const isStill = !!image || source.still;
    if (original && isStill) silentInputs.set(index, nextInput++);
    const transition =
      spec.transition === 'dip' && index > 0 ? ',fade=t=in:d=0.16' : '';
    const dipOut =
      spec.transition === 'dip' && index < spec.cuts.length - 1
        ? `,fade=t=out:st=${Math.max(0, Number(length) - 0.16).toFixed(3)}:d=0.16`
        : '';
    args.push(
      '-threads',
      '2',
      ...(isStill ? ['-loop', '1'] : mov),
      '-ss',
      isStill ? '0' : cut.start.toFixed(3),
      '-t',
      length,
      '-i',
      image ?? source.path,
    );
    const fit =
      spec.fit === 'crop'
        ? 'increase,crop=' + width + ':' + height
        : 'decrease,pad=' + width + ':' + height + ':(ow-iw)/2:(oh-ih)/2';
    filters.push(
      `[${index}:v]scale=${width}:${height}:force_original_aspect_ratio=${fit},setsar=1,fps=30,format=yuv420p,setpts=PTS-STARTPTS${transition}${dipOut}[v${index}]`,
    );
    if (original)
      filters.push(
        `[${silentInputs.get(index) ?? index}:a:0]aresample=48000,aformat=channel_layouts=stereo,apad,atrim=duration=${length},asetpts=PTS-STARTPTS[a${index}]`,
      );
  });
  for (const index of silentInputs.keys()) {
    const cut = spec.cuts[index];
    args.push(
      '-f',
      'lavfi',
      '-t',
      (cut.end - cut.start).toFixed(3),
      '-i',
      'anullsrc=r=48000:cl=stereo',
    );
  }
  const inputs = spec.cuts
    .map((_, index) => `[v${index}]${original ? `[a${index}]` : ''}`)
    .join('');
  filters.push(
    `${inputs}concat=n=${spec.cuts.length}:v=1:a=${original ? 1 : 0}[timeline]${original ? '[original]' : ''}`,
  );
  const overlays: string[] = [];
  if (spec.watermark) {
    await writeFile(resolve(directory, 'watermark.txt'), spec.watermark);
    overlays.push(
      'drawtext=textfile=watermark.txt:expansion=none:font=DejaVu Sans:fontsize=32:fontcolor=white:box=1:boxcolor=black@0.6:x=60:y=60',
    );
  }
  if (spec.textOverlay) {
    await writeFile(resolve(directory, 'overlay.txt'), spec.textOverlay);
    overlays.push(
      'drawtext=textfile=overlay.txt:expansion=none:font=DejaVu Sans:fontsize=38:fontcolor=white:box=1:boxcolor=black@0.6:x=(w-tw)/2:y=h*0.18',
    );
  }
  if (spec.onScreen.length || spec.subtitles !== 'none') {
    const cues = spec.onScreen.length
      ? outputCaptions({
          ...spec,
          transcript: spec.onScreen,
          subtitles: 'original',
        })
      : outputCaptions(spec);
    if (!cues.length)
      invalid('Selected cuts contain no subtitles in the selected track');
    if (
      cues.some(
        (cue) =>
          cue.text.length > 84 || cue.text.length / (cue.end - cue.start) > 25,
      )
    )
      invalid('Shorten or retime captions for mobile readability');
    await writeFile(
      resolve(directory, 'captions.srt'),
      exportSubtitles(cues, 'srt'),
    );
    const size = spec.captionStyle === 'emphasis' ? 20 : 17;
    overlays.push(
      `subtitles=captions.srt:force_style='FontName=DejaVu Sans,FontSize=${size},Outline=2,MarginV=38'`,
    );
  }
  let audioMap: string[] = [];
  if (original) {
    filters.push('[original]loudnorm=I=-16:TP=-1.5:LRA=11[audio]');
    audioMap = ['-map', '[audio]'];
  }
  if (spec.audio === 'voiceover') {
    if (!/^[a-f0-9]{64}\.mp3$/.test(spec.voiceAsset))
      invalid('Save an authorized MP3 voiceover from the Studio inbox');
    const voice = resolve(audioRoot, spec.voiceAsset);
    const metadata = await probe(voice, 'mp3');
    if (metadata.duration > duration + 0.1)
      invalid('Voiceover exceeds cut duration');
    args.push('-f', 'mp3', '-protocol_whitelist', 'file', '-i', voice);
    filters.push(`[${nextInput}:a]loudnorm=I=-16:TP=-1.5:LRA=11,apad[audio]`);
    audioMap = ['-map', '[audio]'];
  }
  filters.push(`[timeline]${overlays.join(',') || 'null'}[picture]`);
  await ffmpeg(
    [
      ...args,
      '-filter_complex',
      filters.join(';'),
      '-map',
      '[picture]',
      ...audioMap,
      '-map_metadata',
      '-1',
      '-t',
      duration.toFixed(3),
      '-c:v',
      'libx264',
      '-preset',
      'veryfast',
      '-threads',
      '2',
      '-crf',
      '23',
      '-pix_fmt',
      'yuv420p',
      '-c:a',
      'aac',
      '-ar',
      '48000',
      '-movflags',
      '+faststart',
      '-fs',
      String(256 * 1024 ** 2),
      'video.mp4',
    ],
    directory,
    signal,
    (time) => report(Math.min(0.98, time / duration)),
  );
  const path = resolve(directory, 'video.mp4');
  const metadata = await probe(path);
  if (
    Math.abs(metadata.duration - duration) > 0.2 ||
    metadata.width !== width ||
    metadata.height !== height ||
    audioMap.length > 0 !== metadata.audioTracks > 0
  )
    invalid('Export failed duration, size or audio validation');
  await ffmpeg(
    [
      ...mov,
      '-i',
      path,
      '-frames:v',
      '1',
      '-vf',
      'scale=360:-2',
      '-threads',
      '1',
      'thumbnail.png',
    ],
    directory,
    signal,
    () => undefined,
  );
  return { ...metadata, files: ['video.mp4', 'thumbnail.png'] };
}

export async function includeStill(
  directory: string,
  image: Buffer,
  filename = 'still.png',
) {
  const path = resolve(directory, filename);
  await writeFile(path, image);
  return { path, audioTracks: 0, still: true };
}

export async function smallAsset(path: string) {
  await localFile(path, 12 * 1024 ** 2);
  return readFile(path);
}

export function ownedPath(kind: 'uploads' | 'inbox', filename: string) {
  if (
    !/^[a-zA-Z0-9_-]{1,80}(?:\.(?:mp4|mov|mp3|m4a|wav))?$/i.test(filename) ||
    basename(filename) !== filename
  )
    invalid('Use a media filename from the Studio inbox');
  return resolve(kind === 'uploads' ? uploadRoot : inboxRoot, filename);
}
