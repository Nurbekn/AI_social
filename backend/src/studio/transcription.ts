import { execFile } from 'node:child_process';
import { lstat, readFile } from 'node:fs/promises';
import { isAbsolute, resolve } from 'node:path';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { invalid, importSubtitles, type Captions } from './studio-spec';

const exec = promisify(execFile);

export interface LocalTranscriber {
  key: string;
  run(
    input: string,
    duration: number,
    directory: string,
    signal: AbortSignal,
    progress: (fraction: number) => void,
  ): Promise<Captions>;
}

export async function localTranscriber(): Promise<LocalTranscriber | null> {
  const model = process.env.STUDIO_WHISPER_MODEL;
  const executable = process.env.STUDIO_WHISPER_CLI || 'whisper-cli';
  if (process.env.STUDIO_WHISPER_CLI && !isAbsolute(executable)) return null;
  if (!model || !isAbsolute(model)) return null;
  const info = await lstat(model).catch(() => null);
  if (!info?.isFile() || !info.size || info.size > 4 * 1024 ** 3) return null;
  const installed = await exec(executable, ['--help'], {
    timeout: 3000,
    maxBuffer: 65536,
  }).then(
    () => true,
    (error: NodeJS.ErrnoException) => Number(error.code) === 1,
  );
  if (!installed) return null;
  const key = createHash('sha256')
    .update(JSON.stringify([model, info.size, info.mtimeMs]))
    .digest('hex');
  return {
    key,
    async run(input, duration, directory, signal, progress) {
      const wave = resolve(directory, 'speech.wav');
      try {
        await exec(
          'ffmpeg',
          [
            '-hide_banner',
            '-loglevel',
            'error',
            '-nostdin',
            '-n',
            '-f',
            'mov',
            '-enable_drefs',
            '0',
            '-protocol_whitelist',
            'file',
            '-i',
            input,
            '-map',
            '0:a:0',
            '-t',
            String(duration),
            '-ac',
            '1',
            '-ar',
            '16000',
            '-c:a',
            'pcm_s16le',
            wave,
          ],
          { timeout: 90000, maxBuffer: 65536, signal, killSignal: 'SIGKILL' },
        );
      } catch {
        return invalid(
          'Audio extraction failed. Check FFmpeg and the source audio track.',
        );
      }
      const prefix = resolve(directory, 'local-transcript');
      const job = exec(
        executable,
        [
          '-ng',
          '-t',
          '2',
          '-m',
          model,
          '-l',
          'auto',
          '-sns',
          '-nf',
          '-ml',
          '70',
          '-sow',
          '-pp',
          '-f',
          wave,
          '-osrt',
          '-of',
          prefix,
        ],
        {
          timeout: 360000,
          maxBuffer: 1024 * 1024,
          signal,
          killSignal: 'SIGKILL',
        },
      );
      job.child.stderr?.setEncoding('utf8').on('data', (chunk: string) => {
        for (const match of chunk.matchAll(/progress\s*=\s*(\d+)\s*%/gi))
          progress(Math.min(0.99, Number(match[1]) / 100));
      });
      try {
        await job;
      } catch {
        return invalid(
          'Local transcription failed or timed out. Check the installed model or import SRT/VTT.',
        );
      }
      const output = prefix + '.srt';
      const stat = await lstat(output).catch(() => null);
      if (!stat?.isFile() || !stat.size || stat.size > 512000)
        return invalid('Local transcription produced no usable subtitle file');
      return importSubtitles(await readFile(output, 'utf8'), duration, true);
    },
  };
}
