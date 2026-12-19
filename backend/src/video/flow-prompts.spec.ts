jest.mock('../model-router/model-router.service', () => ({ ModelRouterService: class {} }));
jest.mock('../database/database.service', () => ({ DatabaseService: class {} }));

import { Logger } from '@nestjs/common';
import { buildFullVoiceover, FlowPromptsService, parseModelJson } from './flow-prompts';

const voiceoverUz = 'Takroriy vazifalarni belgilang va bir xil buyruqlarni bitta tezkor tugmaga bog‘lab qo‘ying.';
const clip = {
  title: 'Natija',
  camera: 'A short gimbal push-in',
  firstAction: 'Lift the device to reveal the indicator',
  secondAction: 'Place it beside the open keyboard',
  sound: 'Soft mechanical clicks',
  voiceoverUz,
  transitionTip: 'Qurilma holatidan keyingi kadrga o‘ting.',
};
const pack = {
  dailyConcept: 'Kichik avtomatlashtirishni ekranda ko‘rsating.',
  coldOpenHook: 'Vaqtni ikki baravar tejang.',
  visualAnchor: 'The same hands, graphite desk and soft blue light, 35mm f/1.8.',
  musicPrompt: 'Minimal cinematic tech pulse, 100 BPM.',
  clips: [clip, clip, clip],
};

const dailyResponse = {
  title: 'Brauzerda vaqt tejaydigan 3 ta AI odati',
  angle: 'Kundalik ishda eng ko‘p vaqt oladigan 3 ta mayda vazifani AI bilan 2 daqiqada hal qilishni ko‘rsating.',
  coldOpenHook: 'Kuniga bir soat tejang.',
  whyTrending: 'Dasturchilar va mutaxassislar murakkab vositalardan ko‘ra darhol natija beradigan amaliy usullarni qidirmoqda.',
  recommendedDurationSec: 16,
  recommendedHookStyle: 'cold_open' as const,
};

function mockDb(overrides?: {
  existing?: { evidence: unknown } | null;
  policy?: { emergencyStop: boolean; officePaused: boolean } | null;
}) {
  return {
    officeInboxItem: {
      findUnique: jest.fn().mockResolvedValue(overrides?.existing ?? null),
      upsert: jest.fn().mockResolvedValue({}),
    },
    automationPolicy: {
      findUnique: jest.fn().mockResolvedValue(overrides?.policy ?? null),
    },
  };
}

describe('FlowPromptsService', () => {
  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function fixture(response: unknown, db?: ReturnType<typeof mockDb>) {
    const generate = jest.fn().mockResolvedValue({ status: 'success', text: JSON.stringify(response) });
    return { generate, service: new FlowPromptsService({ generate } as never, db as never) };
  }

  it('constructs three exact eight-second scenes for 24 seconds and counts the complete narration', async () => {
    const { service, generate } = fixture(pack);
    const result = await service.create({ topic: 'Avtomatlashtirish', durationSec: 24 });
    expect(result.clipCount).toBe(3);
    expect(result.clips.map(({ timecode }) => timecode)).toEqual(['00:00-00:08', '00:08-00:16', '00:16-00:24']);
    expect(result.clips.every(({ flowPrompt }) =>
      flowPrompt.startsWith(result.visualAnchor) &&
      flowPrompt.includes('Strictly NO text') &&
      flowPrompt.includes('NO floating UI overlays') &&
      flowPrompt.includes('NO readable screens') &&
      !/TechTunez|Creative Verification/i.test(flowPrompt),
    )).toBe(true);
    expect(result.musicPrompt).toContain('24 seconds');
    expect(result.musicPrompt).toContain('no vocals');
    expect(result.editPlan).toEqual({
      transitionPreset: 'energetic',
      pace: 'balanced',
      musicMood: 'energetic synth-pulse',
    });
    expect(result.instagramCaption).toBe(pack.coldOpenHook);
    expect(result.hashtags.length).toBe(5);
    expect(result.hashtags).toContain('#reels');
    expect(result.fullVoiceoverUz).toBe([pack.coldOpenHook, voiceoverUz, voiceoverUz, voiceoverUz].join('\n'));
    expect(result.characterCount).toBe(result.fullVoiceoverUz.length);
    expect(generate).toHaveBeenCalledWith(expect.objectContaining({ task: 'video_script', jsonOutput: true }));
    const systemMsg = generate.mock.calls[0][0].messages[0].content as string;
    expect(systemMsg).toContain('CONCRETE SPECIFICITY RULE');
    expect(systemMsg).toContain('VISUAL VARIETY & NON-TALKING-HEAD RULE');
    expect(systemMsg).toContain('LITERAL VISUAL-TO-WORD MATCHING');
    expect(systemMsg).toContain('clips[].stockQueries');
    expect(systemMsg).toContain('editBeats');
    expect(result.calloutBadges).toEqual([]);
    expect(result.editBeats.length).toBeGreaterThanOrEqual(1);
  });

  it.each([
    { seconds: 16, count: 2, minWords: 16, maxWords: 44, minChars: 100, maxChars: 300 },
    { seconds: 24, count: 3, minWords: 24, maxWords: 62, minChars: 150, maxChars: 430 },
  ])('enforces the $seconds-second narration budget including the hook', async ({
    seconds, count, minWords, maxWords, minChars, maxChars,
  }) => {
    const valid = { ...pack, clips: Array.from({ length: count }, () => clip) };
    const result = await fixture(valid).service.create({ topic: 'Avtomatlashtirish', durationSec: seconds });
    expect(result.fullVoiceoverUz.split(/\s+/)).toHaveLength(4 + 12 * count);
    expect(result.characterCount).toBeGreaterThanOrEqual(minChars);
    expect(result.characterCount).toBeLessThanOrEqual(maxChars);

    const perClip = Math.floor(maxWords / count);
    const invalid = [
      { words: [2, ...Array(count - 1).fill(6)], token: 'qisqa' },
      { words: [perClip, ...Array(count - 1).fill(perClip + 3)], token: 'qisqa' },
      { words: Array(count).fill(8), token: 'ab' },
      { words: Array(count).fill(14), token: 'avtomatlashtiriladigan' },
    ];
    for (const { words, token } of invalid) {
      const clips = words.map((length) => ({ ...clip, voiceoverUz: Array(length).fill(token).join(' ') }));
      const { service, generate } = fixture({ ...pack, clips });
      await expect(service.create({ topic: 'Avtomatlashtirish', durationSec: seconds })).rejects.toThrow(
        `${minWords}–${maxWords} words and ${minChars}–${maxChars} characters`,
      );
      expect(generate).toHaveBeenCalledTimes(2);
      expect(generate.mock.calls[1][0].messages[1].content).toContain('PREVIOUS_ATTEMPT_ERROR');
    }
  });

  it('accepts realistic 24-second scripts (34 words / 288 chars and 47 words / 387 chars) on attempt 1', async () => {
    const realistic34 = {
      ...pack,
      clips: [
        { ...clip, voiceoverUz: 'Har kuni bir xil ishlarni qo‘lda bajarish ko‘p vaqt oladi va diqqatni chalg‘itadi.' },
        { ...clip, voiceoverUz: 'Oddiy skript yordamida jarayonni uch soniyada avtomatlashtirish mumkin.' },
        { ...clip, voiceoverUz: 'Natijada haftasiga bir necha soat erkin vaqt tejab qolasiz.' },
      ],
    };
    const first = fixture(realistic34);
    const res1 = await first.service.create({ topic: 'Avtomatlashtirish', durationSec: 24 });
    expect(first.generate).toHaveBeenCalledTimes(1);
    expect(res1.fullVoiceoverUz.split(/\s+/).length).toBeGreaterThanOrEqual(24);
    expect(res1.characterCount).toBeLessThanOrEqual(430);

    const realistic47 = {
      ...pack,
      clips: [
        { ...clip, voiceoverUz: 'Ko‘pchilik dasturchilar har kuni bir xil takroriy buyruqlarni qo‘lda yozib qimmatli vaqtini behuda yo‘qotadi.' },
        { ...clip, voiceoverUz: 'Buning o‘rniga bitta zamonaviy AI yordamchisi va qisqa klaviatura tugmasini ulab qo‘ysangiz hamma jarayon avtomatik ishlaydi.' },
        { ...clip, voiceoverUz: 'Bugunoq sinab ko‘ring va ish unumdorligingiz qanchalik oshganini izohlarda yozib qoldiring.' },
      ],
    };
    const second = fixture(realistic47);
    const res2 = await second.service.create({ topic: 'Avtomatlashtirish', durationSec: 24 });
    expect(second.generate).toHaveBeenCalledTimes(1);
    expect(res2.fullVoiceoverUz.split(/\s+/).length).toBeGreaterThanOrEqual(40);
    expect(res2.characterCount).toBeLessThanOrEqual(430);
  });

  it('parses valid editPlan, instagramCaption, and normalized hashtags from the model', async () => {
    const customPlan = {
      transitionPreset: 'punchy' as const,
      pace: 'fast' as const,
      musicMood: 'UK-garage',
    };
    const { service } = fixture({
      ...pack,
      editPlan: customPlan,
      instagramCaption: 'AI endi ishni 3 baravar tezlashtiryapti.\nSaqlab qo‘ying va @tech_tunez ga obuna bo‘ling!',
      hashtags: [
        '#TechTunez', 'AI', '#dasturlash', '#ai', '#ITUZ', '#uzbektech',
        '#reelsuz', '#coding', '#automation', '#technews', '#productivity', '#future', '#extra',
      ],
      calloutBadges: ['AI xizmatlari 🔥', 'API key & parol', 'Serverga ғоя', 'Extra ignored'],
    });
    const result = await service.create({ topic: 'Tezkor AI vositalari', durationSec: 24 });
    expect(result.editPlan).toEqual(customPlan);
    expect(result.musicPrompt).toContain('Dark Tech-Trap');
    expect(result.instagramCaption).toContain('Saqlab qo‘ying');
    expect(result.hashtags).toHaveLength(12);
    expect(result.hashtags.slice(0, 4)).toEqual(['#techtunez', '#ai', '#dasturlash', '#ituz']);
    expect(result.calloutBadges).toEqual(['AI xizmatlari', 'API key & parol', "Serverga g'oya"]);
  });

  it.each([
    ['brazilian_phonk', 'aggressive 808 cowbell'],
    ['drift_phonk', '130 BPM with dark Memphis cowbell'],
    ['dark_trap', 'crisp trap beat drop'],
    ['jersey_club', 'bouncy kick pattern'],
    ['cinematic_bass', 'dramatic orchestral riser'],
  ] as const)('builds a shared music brief for %s', async (musicStyle, cue) => {
    const { service, generate } = fixture({ ...pack, musicStyle: 'dark_trap', musicPrompt: 'Conflicting genre' });
    const result = await service.create({ topic: 'Avtomatlashtirish', musicStyle });
    expect(result.musicStyle).toBe(musicStyle);
    expect(result.musicPrompt).toContain(cue);
    expect(result.musicPrompt).not.toContain('Conflicting genre');
    expect(result.musicPrompt).toContain('Instrumental only');
    expect(generate.mock.calls[0][0].responseJsonSchema.properties.musicStyle.enum).toEqual([musicStyle]);
  });

  it('uses the selected trend and model arrangement in auto mode', async () => {
    const { service } = fixture({ ...pack, musicStyle: 'jersey_club', musicPrompt: 'Use a sparse kick intro. '.repeat(50) });
    const result = await service.create({ topic: 'Avtomatlashtirish', musicStyle: 'auto' });
    expect(result.musicStyle).toBe('jersey_club');
    expect(result.musicPrompt).toContain('Jersey Club / Viral Bounce');
    expect(result.musicPrompt).toContain('Use a sparse kick intro.');
    expect(result.musicPrompt.length).toBeLessThanOrEqual(1000);
  });

  it('parses markdown-fenced JSON and retries once after invalid JSON', async () => {
    expect(parseModelJson('```json\n{"ok":true}\n```')).toEqual({ ok: true });
    expect(parseModelJson('Here is the result:\n{"ok":1}\nThanks!')).toEqual({ ok: 1 });

    const generate = jest
      .fn()
      .mockResolvedValueOnce({ status: 'success', text: 'not valid json', model: 'flash35' })
      .mockResolvedValueOnce({ status: 'success', text: '```json\n' + JSON.stringify(pack) + '\n```', model: 'flash35' });
    const service = new FlowPromptsService({ generate } as never);
    const result = await service.create({ topic: 'Avtomatlashtirish', durationSec: 24 });
    expect(result.clipCount).toBe(3);
    expect(generate).toHaveBeenCalledTimes(2);
  });

  it('retries transient provider errors and skips retry on NO_ELIGIBLE_PROVIDER', async () => {
    const transient = jest
      .fn()
      .mockResolvedValueOnce({ status: 'deferred', reason: 'PROVIDER_UNAVAILABLE' })
      .mockResolvedValueOnce({ status: 'success', text: JSON.stringify(pack) });
    const service = new FlowPromptsService({ generate: transient } as never);
    const ok = await service.create({ topic: 'Avtomatlashtirish', durationSec: 24 });
    expect(ok.clipCount).toBe(3);
    expect(transient).toHaveBeenCalledTimes(2);

    const noProvider = jest.fn().mockResolvedValue({ status: 'deferred', reason: 'NO_ELIGIBLE_PROVIDER' });
    const blocked = new FlowPromptsService({ generate: noProvider } as never);
    await expect(blocked.create({ topic: 'Avtomatlashtirish' })).rejects.toThrow(/Faol AI modeli topilmadi/);
    expect(noProvider).toHaveBeenCalledTimes(1);
  });

  it('deduplicates coldOpenHook when the first clip already begins with it', async () => {
    expect(buildFullVoiceover('Yopilgan tabni qaytaramiz!', [
      'Yopilgan tabni qaytaramiz! Ctrl+Shift+T tugmasini bosing va bir soniyada qayta oching.',
      'Ikkinchi klip davom etadi.',
    ])).toBe(
      'Yopilgan tabni qaytaramiz! Ctrl+Shift+T tugmasini bosing va bir soniyada qayta oching.\nIkkinchi klip davom etadi.',
    );
    expect(buildFullVoiceover('Salom', ['Salomlar, bugun yangi mavzu.'])).toBe(
      'Salom\nSalomlar, bugun yangi mavzu.',
    );

    const dupVoice = 'Vaqtni ikki baravar tejang. Takroriy vazifalarni belgilang va bir xil buyruqlarni bitta tezkor tugmaga bog‘lab qo‘ying.';
    const { service } = fixture({
      ...pack,
      clips: [{ ...clip, voiceoverUz: dupVoice }, clip, clip],
    });
    const result = await service.create({ topic: 'Avtomatlashtirish', durationSec: 24 });
    expect(result.fullVoiceoverUz).toBe([dupVoice, voiceoverUz, voiceoverUz].join('\n'));
  });

  it('strips leaked brand names from generated flowPrompt visual directions', async () => {
    const leakyPack = {
      ...pack,
      visualAnchor: 'TechTunez studio desk with soft blue light, 35mm lens.',
      clips: [
        { ...clip, firstAction: 'Show Creative Verification badge near the keyboard' },
        clip,
        clip,
      ],
    };
    const { service } = fixture(leakyPack);
    const result = await service.create({ topic: 'AI kelajagi', durationSec: 24, brand: 'TechTunez' });
    expect(result.clips.every(({ flowPrompt }) =>
      !/TechTunez|Creative Verification/i.test(flowPrompt),
    )).toBe(true);
    expect(result.clips.every(({ flowPrompt }) =>
      flowPrompt.includes('Pure live-action cinematic B-roll') &&
      flowPrompt.includes('Strictly NO text, NO letters, NO numbers'),
    )).toBe(true);
  });

  it('rejects the wrong number of scenes and mistimed narration with actionable errors', async () => {
    const short = fixture({ ...pack, clips: [clip] }).service;
    await expect(short.create({ topic: 'Avtomatlashtirish' })).rejects.toThrow(/Wrong clip count/);
    const invalid = fixture({ ...pack, clips: [clip, clip, { ...clip, voiceoverUz: 'Juda qisqa' }] }).service;
    await expect(invalid.create({ topic: 'Avtomatlashtirish' })).rejects.toThrow(/voiceoverUz/);
  });

  it('shares a daily idea across concurrent readers, persists to inbox, and supports force refresh', async () => {
    const db = mockDb();
    const secondResponse = {
      ...dailyResponse,
      title: 'Bir xonani egallagan ilk kompyuter',
      angle: 'Ilk kompyuterlarning jismoniy hajmini ko‘rsating.',
      recommendedDurationSec: 32,
      recommendedHookStyle: 'question' as const,
    };
    const generate = jest
      .fn()
      .mockResolvedValueOnce({ status: 'success', text: JSON.stringify(dailyResponse) })
      .mockResolvedValueOnce({ status: 'success', text: JSON.stringify(secondResponse) });
    const service = new FlowPromptsService({ generate } as never, db as never);

    const [first, second] = await Promise.all([service.dailyIdea(), service.dailyIdea()]);
    expect(second).toEqual(first);
    expect(first.recommendedDurationSec).toBe(16);
    expect(first.recommendedHookStyle).toBe('cold_open');
    expect(first.dailyConcept).toBe(dailyResponse.angle);
    expect(generate).toHaveBeenCalledTimes(1);
    expect(db.officeInboxItem.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { dedupeKey: `daily-reel-idea:${first.day}` },
        create: expect.objectContaining({
          kind: 'opportunity',
          origin: 'Marketing Strategist',
          reference: `daily-reel-idea:${first.day}`,
        }),
      }),
    );

    const refreshed = await service.dailyIdea({ force: true });
    expect(first.format).toBe('aura_grind');
    expect(refreshed.format).toBe('mind_blowing_fact');
    expect(refreshed.title).toBe(secondResponse.title);
    expect(refreshed.recommendedDurationSec).toBe(32);
    expect(generate).toHaveBeenCalledTimes(2);
    const secondCallUserMsg = generate.mock.calls[1][0].messages[1].content as string;
    expect(secondCallUserMsg).toContain(dailyResponse.title);
  });

  it('cycles through every format and rejects repeated topics', async () => {
    let ideaNumber = 0;
    const generate = jest.fn(async () => ({
      status: 'success',
      text: JSON.stringify({ ...dailyResponse, title: `Mavzu ${ideaNumber}`, angle: `Voqea ${ideaNumber}` }),
    }));
    const service = new FlowPromptsService({ generate } as never);
    const formats = [(await service.dailyIdea()).format];
    await expect(service.dailyIdea({ force: true })).rejects.toThrow(/repeats the previous idea/);
    for (let step = 0; step < 5; step += 1) {
      ideaNumber += 1;
      formats.push((await service.dailyIdea({ force: true })).format);
    }
    expect(formats).toEqual(['aura_grind', 'mind_blowing_fact', 'practical_hack', 'mini_story', 'future_vision', 'aura_grind']);
  });

  it('uses a sparse 16-second Aura script and defaults to phonk', async () => {
    const response = { ...pack, clips: [
      { ...clip, voiceoverUz: 'Hamma uxlaganda sen yana bir qator yozasan.' },
      { ...clip, voiceoverUz: 'Tongda kechagi mehnating natija beradi.' },
    ] };
    const { service } = fixture(response);
    const result = await service.create({ topic: 'Tungi kod', format: 'aura_grind' });
    expect(result.durationSec).toBe(16);
    expect(result.fullVoiceoverUz.split(/\s+/)).toHaveLength(16);
    expect(result.musicStyle).toBe('brazilian_phonk');
    const verbose = fixture({
      ...response,
      clips: [
        { ...clip, voiceoverUz: `${voiceoverUz} Yana qo‘shimcha uzun matn yozamiz va davom etamiz.` },
        { ...clip, voiceoverUz: `${voiceoverUz} Ikkinchi klip ham juda uzun qilib yozildi.` },
      ],
    });
    await expect(verbose.service.create({ topic: 'Tungi kod', format: 'aura_grind' })).rejects.toThrow(/voiceover|voiceoverUz/);
  });

  it('hydrates cached daily idea from inbox without calling the model router', async () => {
    const today = new Intl.DateTimeFormat('sv-SE', {
      timeZone: process.env.OWNER_TIMEZONE || 'Asia/Tashkent',
    }).format(new Date());
    const stored = { day: today, ...dailyResponse, dailyConcept: dailyResponse.angle };
    const db = mockDb({ existing: { evidence: stored } });
    const { service, generate } = fixture(dailyResponse, db);

    const idea = await service.dailyIdea();
    expect(idea).toEqual(stored);
    expect(generate).not.toHaveBeenCalled();
  });

  it('ensureMorningDailyIdea skips before 08:00 local time and skips when paused', async () => {
    const prevTz = process.env.OWNER_TIMEZONE;
    process.env.OWNER_TIMEZONE = 'Asia/Tashkent';
    try {
      const db = mockDb();
      const { service, generate } = fixture(dailyResponse, db);
      // 07:30 Asia/Tashkent (UTC+5) = 02:30 UTC
      await service.ensureMorningDailyIdea(new Date('2026-12-18T02:30:00Z'));
      expect(generate).not.toHaveBeenCalled();

      const pausedDb = mockDb({ policy: { emergencyStop: false, officePaused: true } });
      const paused = fixture(dailyResponse, pausedDb);
      // 08:30 Asia/Tashkent = 03:30 UTC
      await paused.service.ensureMorningDailyIdea(new Date('2026-12-18T03:30:00Z'));
      expect(paused.generate).not.toHaveBeenCalled();
    } finally {
      if (prevTz === undefined) delete process.env.OWNER_TIMEZONE;
      else process.env.OWNER_TIMEZONE = prevTz;
    }
  });

  it('creates a unified 6-segment informative_en script with segment-locked visualTypes, FLUX prompts, and dynamic brand handle CTA', async () => {
    const segments = [
      {
        role: 'hook',
        narration: 'Your phone battery dies by five PM because three hidden settings stay on all day.',
        visualType: 'host_hook',
        visualPrompt: 'Bright studio tech creator leaning forward with a smartphone.',
        stockQuery: 'smartphone battery',
      },
      {
        role: 'tip_1',
        stepNumber: 1,
        narration: 'First, open your Wi-Fi settings and turn off constant background scanning. Even when Wi-Fi is off, your phone keeps hunting for networks and draining power every minute.',
        visualType: 'flux_infographic',
        visualPrompt: 'Sleek dark-mode smartphone settings screen showing glowing cyan Wi-Fi scanning toggle switched off on dark charcoal background.',
        stockQuery: 'wifi router',
      },
      {
        role: 'tip_2',
        stepNumber: 2,
        narration: 'Second, disable Background App Refresh for shopping and social apps you rarely open. Stopping silent background sync instantly saves hours of daily battery life.',
        visualType: 'flux_infographic',
        visualPrompt: 'Minimalist dark-mode mobile UI diagram showing glowing cyan battery bar rising as background app icons pause.',
        stockQuery: 'smartphone hand',
      },
      {
        role: 'tip_3',
        stepNumber: 3,
        narration: 'Third, enable the eighty percent charging limit so overnight heat never ages your lithium cells. Keeping your battery between twenty and eighty percent doubles its lifespan.',
        visualType: 'flux_infographic',
        visualPrompt: 'Apple-keynote 3D cutaway of a glowing cyan lithium battery cell stopping cleanly at an eighty percent charge gauge.',
        stockQuery: 'smartphone charging',
      },
      {
        role: 'summary',
        narration: 'Change those three settings in thirty seconds tonight and your phone will easily last until bedtime.',
        visualType: 'flux_infographic',
        visualPrompt: 'Clean dark-mode battery health dashboard glowing cyan with full day power meter.',
        stockQuery: 'laptop screen',
      },
      {
        role: 'cta',
        narration: 'Hit like and follow @smart_daily for more daily smart tech tips!',
        visualType: 'host_outro',
        visualPrompt: 'Tech creator smiling and nodding in a bright acoustic studio.',
        stockQuery: 'glowing technology',
      },
    ];
    const db = {
      brandProfile: {
        findFirst: jest.fn().mockResolvedValue({
          name: 'SmartDaily',
          researchPriorities: { niche: 'Everyday smart tech tips', telegramHandle: '@smart_daily' },
        }),
      },
    };
    const generate = jest.fn().mockResolvedValue({
      status: 'success',
      text: JSON.stringify({
        dailyConcept: 'Three hidden phone settings draining your battery',
        coldOpenHook: 'Stop your battery draining fast',
        headerWhite: 'Battery',
        headerAccent: 'Life Fixes',
        hookCardTitle: '3 BATTERY FIXES',
        hookIcon: 'battery',
        segments,
        instagramCaption: 'Save hours of battery life with 3 quick settings.',
        hashtags: ['#tech', '#smartphone', '#battery', '#tips', '#gadgets'],
      }),
    });
    const service = new FlowPromptsService({ generate } as never, db as never);
    const plan = await service.createInformative({ topic: 'Phone battery tips', brand: 'SmartDaily' });

    expect(plan.segments).toHaveLength(6);
    expect(plan.segments.map((s) => s.role)).toEqual(['hook', 'tip_1', 'tip_2', 'tip_3', 'summary', 'cta']);
    expect(plan.segments[0].visualType).toBe('host_hook');
    expect(plan.segments[1].stepNumber).toBe(1);
    expect(plan.segments[1].visualType).toBe('flux_infographic');
    expect(plan.segments[5].visualType).toBe('host_outro');
    expect(plan.keyCallouts.map((c) => c.segmentIndex)).toEqual([1, 2, 3]);
    expect(plan.headerWhite).toBe('Battery');
    expect(plan.headerAccent).toBe('Life Fixes');
    expect(plan.fullVoiceover).toContain('@smart_daily');
    expect(plan.durationSec).toBeGreaterThanOrEqual(45);
    expect(plan.durationSec).toBeLessThanOrEqual(75);
    const systemPrompt = generate.mock.calls[0][0].messages[0].content as string;
    expect(systemPrompt).toContain('EVERYDAY PEOPLE');
    expect(systemPrompt).toContain('@smart_daily');
    expect(systemPrompt).not.toContain('@tech_tunez');
  });
});
