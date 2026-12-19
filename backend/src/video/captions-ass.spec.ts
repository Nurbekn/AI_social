import {
  alignTextToSegments,
  chunkWords,
  escapeAssText,
  formatAssTime,
  generateAssSubtitles,
  normalizeUzbekLatin,
  proportionalWords,
} from './captions-ass';

describe('captions-ass', () => {
  it('formats ASS timestamps with centisecond precision', () => {
    expect(formatAssTime(0)).toBe('0:00:00.00');
    expect(formatAssTime(2.5)).toBe('0:00:02.50');
    expect(formatAssTime(65.126)).toBe('0:01:05.13');
    expect(formatAssTime(3661.04)).toBe('1:01:01.04');
    expect(formatAssTime(-1)).toBe('0:00:00.00');
  });

  it('escapes ASS override characters and flattens newlines', () => {
    expect(escapeAssText('Salom {\\b1}\ndunyo')).toBe('Salom \\{\\\\b1\\} dunyo');
  });

  it('groups words into punchy 2–3 word chunks and avoids 1-word orphans', () => {
    const words = proportionalWords('AI endi buni uch soniyada qiladi', 6);
    const chunks = chunkWords(words, 3);
    expect(chunks.every((c) => c.words.length >= 1 && c.words.length <= 3)).toBe(true);
    expect(chunks.map((c) => c.words.map((w) => w.word))).toEqual([
      ['AI', 'endi', 'buni'],
      ['uch', 'soniyada', 'qiladi'],
    ]);

    const four = proportionalWords('Bu juda tez ishlaydi', 4);
    const fourChunks = chunkWords(four, 3);
    expect(fourChunks.map((c) => c.words.length)).toEqual([2, 2]);
  });

  it('generates valid 1080x1920 ASS with safe MarginV, pop-in, and active-word highlight using proportional fallback', () => {
    const ass = generateAssSubtitles({
      text: '2027-yilda bu kasb o‘zgaradi. Tayyor misiz?',
      durationSec: 5,
    });
    expect(ass).toContain('PlayResX: 1080');
    expect(ass).toContain('PlayResY: 1920');
    expect(ass).toContain('Style: CapCut,DejaVu Sans Bold,66,&H00FFFFFF,&H0015CCFA,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,6,2,2,80,80,420,1');
    expect(ass).toContain('{\\fscx92\\fscy92\\t(0,90,\\fscx100\\fscy100)}');
    expect(ass).toContain('{\\c&H0015CCFA&}');
    const dialogues = ass.split('\n').filter((line) => line.startsWith('Dialogue: '));
    expect(dialogues.length).toBe(6);
    for (const line of dialogues) {
      expect(line).toMatch(/^Dialogue: 0,\d+:\d{2}:\d{2}\.\d{2},\d+:\d{2}:\d{2}\.\d{2},CapCut,,0,0,0,,/);
    }
  });

  it('supports timed segments and purple highlight, returning empty string for blank input', () => {
    expect(generateAssSubtitles({ text: '   ', durationSec: 5 })).toBe('');
    const ass = generateAssSubtitles({
      segments: [{ start: 1.0, end: 2.5, text: 'Tez natija' }],
      highlight: 'purple',
    });
    expect(ass).toContain('&H00FA8BA7');
    expect(ass).toContain('0:00:01.00');
    expect(ass).toContain('0:00:02.50');
  });

  it('prefers clean script text over garbled segment text while preserving segment timing span', () => {
    const ass = generateAssSubtitles({
      text: 'API kalitini hech qachon yozmang!',
      segments: [
        { start: 0.4, end: 1.8, text: 'hihec kačon' },
        { start: 1.8, end: 3.4, text: 'jozmeng' },
      ],
    });
    expect(ass).toContain('API');
    expect(ass).toContain('kalitini');
    expect(ass).toContain('qachon');
    expect(ass).toContain('yozmang!');
    expect(ass).not.toContain('hihec');
    expect(ass).not.toContain('jozmeng');
    expect(ass).toContain('0:00:00.40');
    expect(ass).toContain('0:00:03.40');
  });

  it('normalizes subtitles to strict ASCII Uzbek Latin (no Cyrillic, foreign diacritics, curly apostrophes, or emojis)', () => {
    expect(normalizeUzbekLatin('Ўзбекча ғоя — қисқача шундай!')).toBe("O'zbekcha g'oya - qisqacha shunday!");
    expect(normalizeUzbekLatin('oʻgʼri, o‘qish, ma’lumot')).toBe("o'g'ri, o'qish, ma'lumot");
    expect(normalizeUzbekLatin('čay šakar şirin ğam žurnal ñam café')).toBe("chay shakar shirin g'am jurnal nam cafe");
    expect(normalizeUzbekLatin('🔥 Diqqat\u200B 🇺🇿')).toBe('Diqqat');

    const ass = generateAssSubtitles({
      text: 'O‘zbekcha ғоя: čiroyli 🔥',
      durationSec: 4,
    });
    expect(ass).toContain("O'zbekcha");
    expect(ass).toContain("g'oya:");
    expect(ass).toContain('chiroyli');
    expect(ass).not.toMatch(/[^\n\x20-\x7E]/);
  });

  it('adds extra pause weight at sentence boundaries and skips silent gaps between Whisper segments', () => {
    const timed = proportionalWords('Salom. Dunyo', 6);
    expect(timed).toHaveLength(2);
    const firstDur = timed[0].end - timed[0].start;
    const secondDur = timed[1].end - timed[1].start;
    expect(firstDur).toBeGreaterThan(secondDur * 1.6);

    const aligned = alignTextToSegments('Salom dunyo yangi hayot', [
      { start: 0.2, end: 1.7, text: 'garbled one' },
      { start: 2.5, end: 4.0, text: 'garbled two' },
    ]);
    expect(aligned.map((w) => w.word)).toEqual(['Salom', 'dunyo', 'yangi', 'hayot']);
    expect(aligned[0].start).toBeCloseTo(0.2, 2);
    expect(aligned[1].end).toBeCloseTo(1.7, 2);
    expect(aligned[2].start).toBeCloseTo(2.5, 2);
    expect(aligned[3].end).toBeCloseTo(4.0, 2);
  });

  it('keeps matching speech boundaries without highlighting words through a pause', () => {
    const ass = generateAssSubtitles({
      text: 'Tez o‘qing!',
      durationSec: 2,
      segments: [
        { text: 'tez', start: 0.1, end: 0.3 },
        { text: "o'qing", start: 0.5, end: 2.1 },
      ],
    });
    const cues = ass.split('\n').filter((line) => line.startsWith('Dialogue:'));
    expect(cues).toHaveLength(2);
    expect(cues[0]).toContain('0:00:00.10,0:00:00.30');
    expect(cues[0]).toMatch(/Tez$/);
    expect(cues[1]).toContain('0:00:00.50,0:00:02.00');
    expect(cues[1]).toMatch(/o'qing!$/);
  });
});
