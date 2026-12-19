jest.mock('../database/database.service', () => ({ DatabaseService: class {} }));
jest.mock('../model-router/model-router.service', () => ({ ModelRouterService: class {} }));
jest.mock('../audio/audio.service', () => ({ AudioService: class {} }));
jest.mock('node:fs/promises', () => ({ mkdir: jest.fn(), writeFile: jest.fn() }));

import { generateAssSubtitles } from './captions-ass';
import { ElevenLabsService } from './elevenlabs.service';
import { FlowPromptsService } from './flow-prompts';

const camera = {
  camera: 'A slow dolly toward the desk',
  firstAction: 'A developer reaches for a keyboard',
  secondAction: 'The camera closes on their hands',
  sound: 'Quiet keys',
};
const english = {
  dailyConcept: 'A tiny change to speed up your builds.',
  coldOpenHook: 'Stop waiting for builds',
  visualAnchor: 'Dark studio with blue lighting',
  musicPrompt: 'A restrained beat',
  clips: [
    { ...camera, title: 'Find the bottleneck', transitionTip: 'Cut on action', voiceover: 'Stop waiting for builds. Check the slowest task first and cache its output locally.' },
    { ...camera, title: 'Keep it fast', transitionTip: 'Hold the last shot', voiceover: 'Run the build again to see how much time the cache saves on each edit.' },
  ],
  instagramCaption: 'Build faster. Save this workflow for your next project.',
  calloutBadges: ['Find the bottleneck', 'Cache the output'],
  hashtags: ['#buildtools', '#DevTools', '#uzbektech', '#devtools', '#DevOps'],
};
const uzbek = {
  ...english,
  coldOpenHook: 'Kutishni bas qiling',
  dailyConcept: 'Qurish vaqtini qisqartirish',
  clips: [
    { ...camera, title: 'Sekin vazifani toping', transitionTip: 'Harakatda kesing', voiceoverUz: 'Kutishni bas qiling. Avval eng sekin ishlayotgan vazifani toping va natijani mahalliy keshda saqlang.' },
    { ...camera, title: 'Tezlikni o‘lchang', transitionTip: 'Oxirgi kadrni ushlang', voiceoverUz: 'Loyihani yana quring va har bir tahrirdan keyin kesh qancha vaqt tejaganini tekshirib ko‘ring.' },
  ],
  instagramCaption: 'Keyingi loyihangiz uchun saqlab qo‘ying.',
  calloutBadges: ['Natijani saqlang', 'Tezlikni o‘lchang'],
  hashtags: ['#dasturlash', '#uzbektech'],
};

describe('Reel language', () => {
  it.each([
    ['en', english],
    ['uz', uzbek],
  ] as const)('generates and captions the requested %s script', async (language, pack) => {
    const generate = jest.fn().mockResolvedValue({ status: 'success', text: JSON.stringify(pack) });
    const result = await new FlowPromptsService({ generate } as never).create({ topic: 'Build caching', durationSec: 16, language });
    expect(result.language).toBe(language);
    expect(result.fullVoiceover.startsWith(pack.coldOpenHook)).toBe(true);
    expect(result.instagramCaption).toBe(pack.instagramCaption);
    expect(result.calloutBadges).toEqual(language === 'uz' ? ['Natijani saqlang', "Tezlikni o'lchang"] : pack.calloutBadges);
    expect(result.hashtags).toHaveLength(language === 'en' ? 5 : 2);
    expect(result.hashtags.includes('#uzbektech')).toBe(language === 'uz');
    const system = generate.mock.calls[0][0].messages[0].content;
    expect(system).toContain(language === 'en' ? 'idiomatic native English' : 'idiomatic Uzbek');
    expect(generateAssSubtitles({ text: result.fullVoiceover, durationSec: 15 })).toContain(language === 'en' ? 'waiting' : 'Kutishni');
  });

  it('keeps English and Uzbek daily ideas in independent caches', async () => {
    const generate = jest.fn().mockImplementation(({ messages }) => {
      const { language } = JSON.parse(messages[1].content);
      const en = language === 'en';
      return { status: 'success', text: JSON.stringify({
        title: en ? 'Build after dark' : 'Tunda kod yozing',
        angle: en ? 'One night, one shipped feature' : 'Tunda yangi funksiyani tayyorlang',
        coldOpenHook: en ? 'Ship before sunrise' : 'Tonggacha tayyor qiling',
        whyTrending: en ? 'A story about focus' : 'Diqqat haqida hikoya',
        recommendedDurationSec: 16,
        recommendedHookStyle: 'cold_open',
      }) };
    });
    const service = new FlowPromptsService({ generate } as never);
    const en = await service.dailyIdea({ language: 'en' });
    const uz = await service.dailyIdea();
    expect(en.title).toBe('Build after dark');
    expect(uz.title).toBe('Tunda kod yozing');
    expect(await service.dailyIdea({ language: 'en' })).toBe(en);
    expect(await service.dailyIdea()).toBe(uz);
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it('uses a premade English voice over a cloned default and preserves Uzbek selection', async () => {
    const audio = { generateReelVoice: jest.fn().mockResolvedValue(Buffer.from('audio')) };
    const service = new ElevenLabsService(audio as never);
    jest.spyOn(service, 'available').mockReturnValue(true);
    jest.spyOn(service, 'defaultVoiceId').mockReturnValue('clone');
    const oldKey = process.env.ELEVENLABS_API_KEY;
    process.env.ELEVENLABS_API_KEY = 'fixture';
    const fetch = jest.spyOn(globalThis, 'fetch').mockImplementation(async () => Response.json({ voices: [
      { voice_id: 'clone', name: 'My voice', category: 'cloned', labels: { language: 'en' } },
      { voice_id: 'bill', name: 'Bill', category: 'premade', labels: { language: 'en' } },
      { voice_id: 'adam', name: 'Adam', category: 'premade', labels: { language: 'en' } },
      { voice_id: 'uzbek', name: 'Sardor', category: 'cloned', labels: { language: 'uz' } },
    ] }));
    try {
      expect((await service.listVoices('en')).map(voice => voice.voiceId)).toEqual(['adam', 'bill']);
      expect((await service.listVoices('uz'))[0].voiceId).toBe('uzbek');
      await service.generate('Build faster.', undefined, 'en');
      await expect(service.generate('Build faster.', 'clone', 'en')).rejects.toThrow(/inglizcha ovoz/);
      await service.generate('Tezroq ishlang.', 'uzbek', 'uz');
      expect(audio.generateReelVoice.mock.calls).toEqual([['Build faster.', 'adam', 'en'], ['Tezroq ishlang.', 'uzbek']]);
    } finally {
      fetch.mockRestore();
      if (oldKey === undefined) delete process.env.ELEVENLABS_API_KEY;
      else process.env.ELEVENLABS_API_KEY = oldKey;
    }
  });
});
