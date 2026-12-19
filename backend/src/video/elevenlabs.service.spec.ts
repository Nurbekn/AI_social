import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { AudioService } from '../audio/audio.service';
import { ElevenLabsService, sortElevenLabsVoices } from './elevenlabs.service';

let outputRoot: string;
jest.mock('./finish', () => ({
  get reelOutputRoot() { return outputRoot; },
  reelDownloadPath: (filename: string) => resolve(outputRoot, filename),
}));

const mp3 = Buffer.from(
  'SUQzBAAAAAAAIlRTU0UAAAAOAAADTGF2ZjYyLjMuMTAwAAAAAAAAAAAAAAD/8yDEAAAAA0gAAAAATEFNRTMuMTAxIChiZXRhIDMpVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//MixCcAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVX/8yDETwAAA0gAAAAAVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVV//MgxHYAAANIAAAAAFVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVf/zIMSdAAADSAAAAABVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVVU=',
  'base64',
);

describe('ElevenLabsService', () => {
  const generateReelVoice = jest.fn();
  const service = new ElevenLabsService({ generateReelVoice } as never);

  beforeEach(() => {
    jest.replaceProperty(process, 'env', { ...process.env, ENABLE_ELEVENLABS: 'true', ELEVENLABS_API_KEY: '' });
    generateReelVoice.mockClear();
  });

  afterEach(() => jest.restoreAllMocks());

  it('rejects more than 2000 characters before calling the provider', async () => {
    process.env.ELEVENLABS_API_KEY = 'fixture';
    await expect(service.generate('a'.repeat(2001))).rejects.toThrow('Ovoz matni 1–2000 belgi bo‘lishi kerak.');
    expect(generateReelVoice).not.toHaveBeenCalled();
  });

  it('rejects missing credentials before calling the provider', async () => {
    expect(service.available()).toBe(false);
    await expect(service.generate('Salom')).rejects.toBeInstanceOf(ForbiddenException);
    expect(generateReelVoice).not.toHaveBeenCalled();
  });

  it('rejects music without a configured API key', async () => {
    const request = jest.spyOn(global, 'fetch');
    await expect(new ElevenLabsService(new AudioService()).generateMusic({
      prompt: 'Instrumental pulse', durationSec: 24,
    })).rejects.toBeInstanceOf(ForbiddenException);
    expect(request).not.toHaveBeenCalled();
  });

  it.each([7, 65, 8.0001])('rejects invalid music duration %s before calling the provider', async durationSec => {
    process.env.ELEVENLABS_API_KEY = 'fixture';
    const request = jest.spyOn(global, 'fetch');
    await expect(new ElevenLabsService(new AudioService()).generateMusic({
      prompt: 'Instrumental pulse', durationSec,
    })).rejects.toBeInstanceOf(BadRequestException);
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    { tier: 'free', character_count: 0, character_limit: 10000, can_extend_character_limit: false },
    { tier: 'starter', character_count: 100, character_limit: 10000, can_extend_character_limit: true },
    { tier: 'starter', character_count: 9500, character_limit: 30000, can_extend_character_limit: false },
  ])('blocks generation when the plan or credit guard fails (%#)', async quota => {
    process.env.ELEVENLABS_API_KEY = 'fixture';
    const request = jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json(quota));
    await expect(new ElevenLabsService(new AudioService()).generateMusic({
      prompt: 'Instrumental pulse', durationSec: 24,
    })).rejects.toBeInstanceOf(ForbiddenException);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('saves a private MP3 and returns the estimated cost after a valid instrumental request', async () => {
    process.env.ELEVENLABS_API_KEY = 'fixture';
    outputRoot = await mkdtemp(resolve('node_modules', 'elevenlabs-music-'));
    const request = jest.spyOn(global, 'fetch')
      .mockResolvedValueOnce(Response.json({
        tier: 'starter', status: 'active', character_count: 100, character_limit: 10000,
        can_extend_character_limit: false, max_credit_limit_extension: 0,
      }))
      .mockResolvedValueOnce(new Response(new Uint8Array(mp3), { headers: { 'content-type': 'audio/mpeg' } }));
    try {
      const music = await new ElevenLabsService(new AudioService()).generateMusic({ prompt: ' Instrumental pulse ', durationSec: 24 });
      expect(request).toHaveBeenNthCalledWith(2, 'https://api.elevenlabs.io/v1/music', expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ prompt: 'Instrumental pulse', music_length_ms: 24000, force_instrumental: true, model_id: 'music_v2_5' }),
      }));
      expect(music).toEqual({ filename: expect.stringMatching(/\.mp3$/), durationSec: 24, estimatedCredits: 360, model: 'music_v2_5' });
      const path = resolve(outputRoot, music.filename);
      expect(await readFile(path)).toEqual(mp3);
      expect((await stat(path)).mode & 0o777).toBe(0o600);
    } finally {
      await rm(outputRoot, { recursive: true, force: true });
    }
  });

  it('sorts Uzbek voices first, then cloned and multilingual voices, and maps /v1/voices', async () => {
    const sorted = sortElevenLabsVoices([
      { voiceId: 'en1', name: 'Zara', language: 'en', labels: { accent: 'american' }, isUzbek: false },
      { voiceId: 'multi1', name: 'Adam', language: 'en', labels: { description: 'multilingual warm' }, isUzbek: false },
      { voiceId: 'clone1', name: 'Nurbek Clone', language: '', labels: {}, isUzbek: false, category: 'cloned' },
      { voiceId: 'uz1', name: 'Sardor', language: 'uz', labels: { language: 'uzbek' }, isUzbek: true },
    ]);
    expect(sorted.map((v) => v.voiceId)).toEqual(['uz1', 'clone1', 'multi1', 'en1']);

    process.env.ELEVENLABS_API_KEY = 'fixture';
    jest.spyOn(global, 'fetch').mockResolvedValueOnce(Response.json({
      voices: [
        { voice_id: 'v_en', name: 'Rachel', category: 'premade', labels: { language: 'en' } },
        { voice_id: 'v_mirzaev', name: 'Mirzaev', category: 'premade', labels: {} },
        { voice_id: 'v_uz', name: 'Aziza', category: 'premade', labels: { language: 'Uzbek' } },
        { voice_id: 'v_bad/../id', name: 'Bad', category: 'premade', labels: {} },
      ],
    }));
    const list = await service.listVoices();
    expect(list).toEqual([
      { voiceId: 'v_uz', name: 'Aziza', language: 'Uzbek', labels: { language: 'Uzbek' }, isUzbek: true },
      { voiceId: 'v_mirzaev', name: 'Mirzaev', language: '', labels: {}, isUzbek: true },
      { voiceId: 'v_en', name: 'Rachel', language: 'en', labels: { language: 'en' }, isUzbek: false },
    ]);
  });
});
