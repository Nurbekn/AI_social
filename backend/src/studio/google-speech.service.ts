import { Injectable } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import {
  mkdir,
  readFile,
  writeFile,
  mkdtemp,
  copyFile,
  rm,
  lstat,
} from 'node:fs/promises';
import { constants } from 'node:fs';
import { resolve } from 'node:path';

import { DatabaseService } from '../database/database.service';
import { GeminiService } from '../google-providers/gemini.service';
import { ModelQuotaService } from '../google-providers/model-quota.service';

import { captions, invalid } from './studio-spec';
import { inboxRoot, probe } from './local-media';
import type { LocalTranscriber } from './transcription';

const exec = promisify(execFile);

type Word = {
  type: string;
  text?: string;
  start_offset?: string;
  end_offset?: string;
};

type Interaction = {
  status: string;
  steps?: Array<{
    type: string;
    content?: Array<{
      type: string;
      data?: string;
      annotations?: Word[];
    }>;
  }>;
};

const TRANSCRIBE = 'gemini-transcribe-1';

const TTS_MODELS = [
  { id: 'gemini-3.8-flash-tts', quota: 'tts38' },
  { id: 'gemini-3.8-flash-lite-tts', quota: 'tts38lite' },
] as const;

function allowed(env: string, id: string) {
  return (process.env[env] ?? '')
    .split(',')
    .map(value => value.trim())
    .includes(id);
}

function seconds(value?: string) {
  if (!value || !/^\d+(?:\.\d+)?s$/.test(value)) return NaN;
  return Number(value.slice(0, -1));
}

export function wordCaptions(result: Interaction, duration: number) {
  const words = (result.steps ?? [])
    .filter(step => step.type === 'model_output')
    .flatMap(step => step.content ?? [])
    .filter(content => content.type === 'text')
    .flatMap(content => content.annotations ?? [])
    .filter(word => word.type === 'word_info');

  if (!words.length) invalid('Transcription returned no timed words');

  const cues: Array<{ start: number; end: number; text: string }> = [];

  for (const word of words) {
    const start = seconds(word.start_offset);
    const end = seconds(word.end_offset);
    const text = word.text?.trim();

    if (
      !text ||
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      end <= start ||
      end > duration
    ) invalid('Invalid transcription timestamps');

    const previous = cues.at(-1);
    if (previous && start < previous.end)
      invalid('Overlapping transcription timestamps');

    if (
      previous &&
      start - previous.end <= 0.7 &&
      end - previous.start <= 5 &&
      previous.text.length + text.length + 1 <= 70
    ) {
      previous.end = end;
      previous.text += ' ' + text;
    } else {
      cues.push({ start, end, text });
    }
  }

  return captions(cues, duration);
}

@Injectable()
export class GoogleSpeechService {
  private voiceBusy = false;

  constructor(
    private readonly db: DatabaseService,
    private readonly gemini: GeminiService,
    private readonly quota: ModelQuotaService,
  ) {}

  get transcribeReady() {
    return (
      this.gemini.fundingVerified &&
      process.env.ENABLE_GOOGLE_TRANSCRIBE === 'true' &&
      allowed('GEMINI_FREE_TRANSCRIBE_MODELS', TRANSCRIBE)
    );
  }

  get ttsReady() {
    return (
      this.gemini.fundingVerified &&
      process.env.ENABLE_GOOGLE_TTS === 'true' &&
      TTS_MODELS.some(model => allowed('GEMINI_FREE_TTS_MODELS', model.id))
    );
  }

  private async checkSafety() {
    const policy = await this.db.automationPolicy.findUnique({
      where: { id: 'owner' },
    });
    if (!policy || policy.emergencyStop) invalid('AI execution is blocked');
  }

  private async interaction(body: Record<string, unknown>, signal: AbortSignal) {
    await this.checkSafety();
    signal.throwIfAborted();
    return fetch('https://generativelanguage.googleapis.com/v1beta/interactions', {
      method: 'POST',
      headers: {
        'x-goog-api-key': process.env.GEMINI_API_KEY!,
        'Content-Type': 'application/json',
      },
      redirect: 'error',
      signal,
      body: JSON.stringify({ ...body, store: false }),
    });
  }

  transcriber(): LocalTranscriber | null {
    if (!this.transcribeReady) return null;
    return {
      key: 'google-transcribe-1-verbatim-v1',
      run: async (input, duration, directory, signal, progress) => {
        if (duration > 300)
          invalid('Cloud transcription pilot supports up to 5 minutes');

        const wave = resolve(directory, 'google-speech.wav');
        await exec('ffmpeg', [
          '-hide_banner', '-loglevel', 'error', '-nostdin', '-n',
          '-f', 'mov', '-enable_drefs', '0', '-protocol_whitelist', 'file',
          '-i', input, '-map', '0:a:0', '-t', String(duration),
          '-ac', '1', '-ar', '16000', '-c:a', 'pcm_s16le', wave,
        ], {
          timeout: 90000,
          maxBuffer: 65536,
          signal,
          killSignal: 'SIGKILL',
        });

        progress(0.2);
        const audio = await readFile(wave);
        if (!audio.length || audio.length > 10 * 1024 ** 2)
          invalid('Invalid audio input size');

        const estimatedTokens = Math.ceil(duration * 64) + 2048;
        if (!this.transcribeReady) invalid('Transcription provider disabled');
        if (!(await this.quota.reserve('transcribe1', estimatedTokens)))
          invalid('Transcription budget exhausted');

        const response = await this.interaction({
          model: TRANSCRIBE,
          input: [{
            type: 'audio',
            mime_type: 'audio/wav',
            data: audio.toString('base64'),
          }],
          generation_config: {
            transcription_config: {
              mode: {
                type: 'verbatim',
                timestamp_granularities: ['word'],
              },
            },
          },
        }, AbortSignal.any([signal, AbortSignal.timeout(120000)]));

        if (response.status === 429) {
          await this.quota.cooldown('transcribe1', response.headers.get('retry-after'));
          invalid('Google transcription quota exceeded');
        }
        if (!response.ok) invalid('Google transcription failed');

        const result = await response.json() as Interaction;
        if (result.status !== 'completed') invalid('Transcription did not complete');
        const transcript = wordCaptions(result, duration);
        progress(0.99);
        return transcript;
      },
    };
  }

  async generateVoice(text: string) {
    if (typeof text !== 'string' || !text.trim() || text.trim().length > 500)
      invalid('Voiceover must contain 1–500 characters');
    if (!this.ttsReady) invalid('Google TTS is not configured');
    if (this.voiceBusy) invalid('Voice generation is already running');

    this.voiceBusy = true;
    let directory: string | undefined;
    try {
      await this.checkSafety();
      const voice = 'Kore';
      await mkdir(inboxRoot, { recursive: true, mode: 0o700 });

      for (const model of TTS_MODELS) {
        if (!allowed('GEMINI_FREE_TTS_MODELS', model.id)) continue;

        const hash = createHash('sha256')
          .update(JSON.stringify([model.id, voice, text.trim(), 'professional-narration-v1']))
          .digest('hex');
        const filename = `${hash}.mp3`;
        const destination = resolve(inboxRoot, filename);
        const cached = await lstat(destination).catch(() => null);
        if (cached?.isFile() && cached.size > 0) {
          const media = await probe(destination, 'mp3');
          return { filename, model: model.id, cached: true, duration: media.duration };
        }

        const estimatedTokens = Buffer.byteLength(text, 'utf8') + 256;
        if (!this.ttsReady) invalid('Google TTS provider disabled');
        if (!(await this.quota.reserve(model.quota, estimatedTokens))) continue;

        const response = await this.interaction({
          model: model.id,
          input: [{
            type: 'user_input',
            content: [{
              type: 'text',
              text: text.trim(),
              annotations: [{
                type: 'speech_metadata',
                style: 'Natural, clear, professional narration. Moderate pace.',
              }],
            }],
          }],
          response_format: { type: 'audio', mime_type: 'audio/wav' },
          generation_config: { speech_config: [{ voice }] },
        }, AbortSignal.timeout(90000));

        if (response.status === 429) {
          await this.quota.cooldown(model.quota, response.headers.get('retry-after'));
          invalid('Google TTS quota exceeded');
        }
        if (!response.ok) invalid('Google voice generation failed');

        const result = await response.json() as Interaction;
        if (result.status !== 'completed') invalid('Voice generation did not complete');
        const audio = (result.steps ?? [])
          .filter(step => step.type === 'model_output')
          .flatMap(step => step.content ?? [])
          .filter(part => part.type === 'audio')
          .at(-1)?.data;
        if (!audio || audio.length > 24 * 1024 ** 2)
          invalid('Invalid generated audio');

        const wav = Buffer.from(audio, 'base64');
        if (
          wav.length < 44 ||
          wav.toString('ascii', 0, 4) !== 'RIFF' ||
          wav.toString('ascii', 8, 12) !== 'WAVE'
        ) invalid('Unexpected audio format');

        directory = await mkdtemp(resolve(inboxRoot, '.tts-'));
        const input = resolve(directory, 'voice.wav');
        const output = resolve(directory, 'voice.mp3');
        await writeFile(input, wav, { mode: 0o600, flag: 'wx' });
        await exec('ffmpeg', [
          '-hide_banner', '-loglevel', 'error', '-nostdin', '-n',
          '-f', 'wav', '-protocol_whitelist', 'file', '-i', input,
          '-vn', '-map_metadata', '-1', '-c:a', 'libmp3lame',
          '-b:a', '128k', output,
        ], { timeout: 30000, maxBuffer: 65536 });

        const media = await probe(output, 'mp3');
        await this.checkSafety();
        await copyFile(output, destination, constants.COPYFILE_EXCL);
        return { filename, model: model.id, cached: false, duration: media.duration };
      }

      invalid('Voice generation budget exhausted');
    } finally {
      if (directory) await rm(directory, { recursive: true, force: true });
      this.voiceBusy = false;
    }
  }
}
