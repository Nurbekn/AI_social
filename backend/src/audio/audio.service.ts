import {
  Injectable,
  BadRequestException,
  ForbiddenException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

@Injectable()
export class AudioService {
  private busy = false;

  private async exclusive<T>(run: () => Promise<T>) {
    if (this.busy) throw new ConflictException('Audio engine busy');
    this.busy = true;
    try { return await run(); }
    finally { this.busy = false; }
  }

  private async subscription(key: string) {
    const response = await fetch('https://api.elevenlabs.io/v1/user/subscription', {
      headers: { 'xi-api-key': key },
      redirect: 'error',
      signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error('Quota unavailable');
    return await response.json() as {
      tier?: string;
      status?: string;
      character_count?: number;
      character_limit?: number;
      can_extend_character_limit?: boolean;
      allowed_to_extend_character_limit?: boolean;
      max_credit_limit_extension?: number | string;
    };
  }

  async withMusicBudget<T>(key: string, estimatedCredits: number, run: () => Promise<T>) {
    return this.exclusive(async () => {
      const quota = await this.subscription(key).catch(() => {
        throw new ServiceUnavailableException('ElevenLabs kredit qoldig‘ini tekshirib bo‘lmadi.');
      });
      if (!quota.tier?.trim() || quota.tier.toLowerCase() === 'free' ||
        (quota.status !== undefined && quota.status !== 'active')) {
        throw new ForbiddenException('ElevenLabs Music API uchun faol pullik obuna kerak.');
      }
      const limit = Math.min(quota.character_limit ?? NaN, 10_000);
      const used = quota.character_count ?? NaN;
      // Explicit zero overrides an entitlement that allows the workspace to opt into overage.
      const noOverage = quota.allowed_to_extend_character_limit !== true &&
        (quota.max_credit_limit_extension === 0 ||
          (quota.max_credit_limit_extension === undefined && quota.can_extend_character_limit === false));
      if (!Number.isSafeInteger(quota.character_limit) || !Number.isSafeInteger(used) ||
        limit <= 0 || used < 0 || !noOverage ||
        limit - used < Math.ceil(limit * 0.5) + estimatedCredits * 2) {
        throw new ForbiddenException('ElevenLabs kredit zaxirasi yetarli emas yoki limitdan ortiq sarf yoqilgan.');
      }
      return run();
    });
  }

  async generate(text: string): Promise<Buffer> {
    if (typeof text !== 'string' || !text.trim() || text.trim().length > 500) {
      throw new BadRequestException('Audio text must contain 1–500 characters');
    }
    return this.generateConfigured(text.trim(), process.env.ELEVENLABS_VOICE_ID, process.env.ELEVENLABS_MODEL);
  }

  async generateReelVoice(text: string, voiceId?: string, language: 'uz' | 'en' = 'uz'): Promise<Buffer> {
    return this.generateConfigured(
      text, voiceId ?? (process.env.ELEVENLABS_VOICE_ID?.trim() || 'EXAVITQu4vr4xnSDxMaL'), 'eleven_v3', true, language,
    );
  }

  private async generateConfigured(
    text: string,
    voice: string | undefined,
    model: string | undefined,
    reel = false,
    languageCode?: string,
  ) {
    const key = process.env.ELEVENLABS_API_KEY;
    if (
      process.env.ENABLE_ELEVENLABS !== 'true' ||
      !key ||
      !voice ||
      !/^[a-zA-Z0-9_-]+$/.test(voice) ||
      !model
    ) {
      throw new ForbiddenException('Audio provider disabled or unconfigured');
    }
    return this.exclusive(async () => {
      try {
        const hash = createHash('sha256')
          .update(JSON.stringify([voice, model, languageCode ?? '', text]))
          .digest('hex');
        const directory = resolve('storage/audio');
        await mkdir(directory, { recursive: true, mode: 0o700 });
        const path = resolve(directory, `${hash}.mp3`);
        try {
          return await readFile(path);
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
        }
        const quota = await this.subscription(key);
        const limit = Number(quota.character_limit);
        const used = Number(quota.character_count);
        const remaining = limit - used;
        if (
          quota.can_extend_character_limit !== false ||
          !Number.isFinite(used) || used < 0 ||
          (reel && used + text.length * 2 > 10_000) ||
          !Number.isFinite(remaining) ||
          remaining <
            Math.max(text.length * 2, Number(quota.character_limit) * 0.5)
        ) {
          throw new Error('Audio quota blocked');
        }
        const response = await fetch(
          `https://api.elevenlabs.io/v1/text-to-speech/${voice}?output_format=mp3_44100_128`,
          {
            method: 'POST',
            headers: { 'xi-api-key': key, 'Content-Type': 'application/json' },
            redirect: 'error',
            signal: AbortSignal.timeout(60000),
            body: JSON.stringify({
              text,
              model_id: model,
              ...(languageCode ? { language_code: languageCode } : {}),
            }),
          },
        );
        if (
          !response.ok ||
          !response.headers.get('content-type')?.startsWith('audio/')
        ) {
          throw new Error('Audio generation failed');
        }
        const audio = Buffer.from(await response.arrayBuffer());
        if (!audio.length || audio.length > 10 * 1024 ** 2)
          throw new Error('Invalid audio size');
        try {
          await writeFile(path, audio, { flag: 'wx', mode: 0o600 });
        } catch (error) {
          if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
          return await readFile(path);
        }
        return audio;
      } catch {
        throw new ServiceUnavailableException(
          'Audio unavailable. Review quota and provider.',
        );
      }
    });
  }
}
