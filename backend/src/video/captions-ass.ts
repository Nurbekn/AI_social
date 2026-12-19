export interface TimedSegment {
  start: number;
  end: number;
  text: string;
}

export interface TimedWord {
  word: string;
  start: number;
  end: number;
}

export interface CaptionChunk {
  words: TimedWord[];
  start: number;
  end: number;
}

export interface AssCaptionOptions {
  segments?: readonly TimedSegment[];
  words?: readonly TimedWord[];
  text?: string;
  durationSec?: number;
  highlight?: 'yellow' | 'purple';
  maxWordsPerChunk?: number;
}

// ASS uses &HAABBGGRR (reversed RGB, 00 = fully opaque).
const COLOR_WHITE = '&H00FFFFFF';
const COLOR_YELLOW = '&H0015CCFA'; // #FACC15
const COLOR_PURPLE = '&H00FA8BA7'; // #A78BFA
const POP_IN_TAG = '{\\fscx92\\fscy92\\t(0,90,\\fscx100\\fscy100)}';

const CYRILLIC_TO_UZ_LATIN: Record<string, string> = {
  А: 'A', а: 'a', Б: 'B', б: 'b', В: 'V', в: 'v', Г: 'G', г: 'g',
  Ғ: "G'", ғ: "g'", Д: 'D', д: 'd', Е: 'E', е: 'e', Ё: 'Yo', ё: 'yo',
  Ж: 'J', ж: 'j', З: 'Z', з: 'z', И: 'I', и: 'i', Й: 'Y', й: 'y',
  К: 'K', к: 'k', Қ: 'Q', қ: 'q', Л: 'L', л: 'l', М: 'M', м: 'm',
  Н: 'N', н: 'n', О: 'O', о: 'o', П: 'P', п: 'p', Р: 'R', р: 'r',
  С: 'S', с: 's', Т: 'T', т: 't', У: 'U', у: 'u', Ў: "O'", ў: "o'",
  Ф: 'F', ф: 'f', Х: 'X', х: 'x', Ҳ: 'H', ҳ: 'h', Ц: 'Ts', ц: 'ts',
  Ч: 'Ch', ч: 'ch', Ш: 'Sh', ш: 'sh', Щ: 'Sh', щ: 'sh', Ъ: "'", ъ: "'",
  Ы: 'I', ы: 'i', Ь: '', ь: '', Э: 'E', э: 'e', Ю: 'Yu', ю: 'yu',
  Я: 'Ya', я: 'ya',
};

const DIACRITIC_TO_UZ_LATIN: Record<string, string> = {
  Č: 'Ch', č: 'ch', Ć: 'Ch', ć: 'ch', Ç: 'Ch', ç: 'ch',
  Š: 'Sh', š: 'sh', Ş: 'Sh', ş: 'sh',
  Ž: 'J', ž: 'j',
  Ğ: "G'", ğ: "g'",
  Ö: "O'", ö: "o'",
  Ñ: 'N', ñ: 'n', Ń: 'N', ń: 'n',
  İ: 'I', ı: 'i',
  Ł: 'L', ł: 'l', Đ: 'D', đ: 'd', Ð: 'D', ð: 'd',
  Ø: 'O', ø: 'o', ß: 'ss',
};

/**
 * Normalizes text to clean standard Uzbek Latin (ASCII a-z, o', g', sh, ch, ng, digits, basic
 * punctuation) so ASS/libass renders zero Cyrillic, foreign diacritics, or "□" tofu boxes.
 */
export function normalizeUzbekLatin(text: string): string {
  return text
    .replace(/[\r\n\t\u00AD\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFE0E\uFE0F\uFEFF\uFFFC\uFFFD\u20E3]+/g, ' ')
    .replace(/[\p{C}\p{Zl}\p{Zp}\p{Extended_Pictographic}\p{So}\u{1F1E6}-\u{1F1FF}]+/gu, ' ')
    .replace(/[\u02BB\u02BC\u2018\u2019\u201A\u201B\u0060\u00B4\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F\u00AB\u00BB]/g, '"')
    .replace(/[\u2013\u2014]/g, '-')
    .replace(/[\u0400-\u04FF]/g, (ch) => CYRILLIC_TO_UZ_LATIN[ch] ?? '')
    .replace(/[ČčĆćÇçŠšŞşŽžĞğÖöÑñŃńİıŁłĐđÐðØøß]/g, (ch) => DIACRITIC_TO_UZ_LATIN[ch] ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\x20-\x7E]+/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

export function escapeAssText(text: string): string {
  return normalizeUzbekLatin(text)
    .replace(/\\/g, '\\\\')
    .replace(/\{/g, '\\{')
    .replace(/\}/g, '\\}');
}

export function formatAssTime(seconds: number): string {
  const safe = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const totalCs = Math.round(safe * 100);
  const cs = totalCs % 100;
  const s = Math.floor(totalCs / 100) % 60;
  const m = Math.floor(totalCs / 6000) % 60;
  const h = Math.floor(totalCs / 360000);
  return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function wordWeight(word: string): number {
  const base = Math.max(2, word.replace(/[^a-zA-Z0-9]+/g, '').length || word.length);
  if (/[.!?][")'\]]*$/.test(word)) return base + 5.0;
  if (/[:;][")'\]]*$/.test(word)) return base + 3.0;
  if (/[,][")'\]]*$/.test(word)) return base + 2.2;
  return base;
}

export function proportionalWords(text: string, durationSec: number, offsetSec = 0): TimedWord[] {
  if (!Number.isFinite(durationSec) || durationSec <= 0) return [];
  const tokens = normalizeUzbekLatin(text)
    .split(/\s+/)
    .filter(Boolean);
  if (!tokens.length) return [];

  const weights = tokens.map(wordWeight);
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  let cursor = Math.max(0, offsetSec);
  const endBound = cursor + durationSec;

  return tokens.map((word, index) => {
    const start = cursor;
    const isLast = index === tokens.length - 1;
    const slice = (weights[index] / totalWeight) * durationSec;
    const end = isLast ? endBound : Math.min(endBound, start + Math.max(0.04, slice));
    cursor = end;
    return { word, start, end };
  });
}

export function segmentsToWords(segments: readonly TimedSegment[]): TimedWord[] {
  const result: TimedWord[] = [];
  for (const segment of segments) {
    if (!Number.isFinite(segment.start) || !Number.isFinite(segment.end) || segment.end <= segment.start) {
      continue;
    }
    const words = proportionalWords(segment.text, segment.end - segment.start, segment.start);
    result.push(...words);
  }
  return result;
}

export function chunkWords(words: readonly TimedWord[], maxWords = 3): CaptionChunk[] {
  const limit = Math.max(1, Math.min(3, Math.floor(maxWords)));
  const groups: TimedWord[][] = [];
  let current: TimedWord[] = [];
  let currentChars = 0;

  for (const item of words) {
    const nextChars = currentChars + (current.length ? 1 : 0) + item.word.length;
    const previous = current[current.length - 1];
    const pause = previous && item.start - previous.end >= 0.1;
    const tooLong = pause || current.length >= limit || (current.length >= 2 && nextChars > 22);
    if (tooLong) {
      groups.push(current);
      current = [];
      currentChars = 0;
    }
    current.push(item);
    currentChars += (current.length > 1 ? 1 : 0) + item.word.length;
    if (/[.!?]["’”)]?$/.test(item.word) && current.length >= 1) {
      groups.push(current);
      current = [];
      currentChars = 0;
    }
  }
  if (current.length) groups.push(current);

  // Rebalance a trailing 1-word orphan when the previous chunk has 3 words and no terminal punctuation.
  if (groups.length >= 2 && limit === 3) {
    const last = groups[groups.length - 1];
    const prev = groups[groups.length - 2];
    if (last.length === 1 && prev.length === 3 && last[0].start - prev[2].end < 0.1 && !/[.!?]["’”)]?$/.test(prev[2].word)) {
      last.unshift(prev.pop()!);
    }
  }

  return groups.map((group) => ({
    words: group,
    start: group[0].start,
    end: Math.max(group[0].start + 0.05, group[group.length - 1].end),
  }));
}

export function alignTextToSegments(
  text: string,
  segments: readonly TimedSegment[],
  fallbackDurationSec?: number,
): TimedWord[] {
  const tokens = normalizeUzbekLatin(text).split(/\s+/).filter(Boolean);
  if (!tokens.length) return [];
  const valid = segments
    .filter((s) => Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start)
    .map((s) => ({ ...s, start: Math.max(0, s.start), end: Math.min(s.end, fallbackDurationSec ?? Infinity) }))
    .filter((s) => s.end > s.start)
    .sort((a, b) => a.start - b.start);

  const spokenToken = (word: string) => normalizeUzbekLatin(word).toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9']+$/g, '');
  if (valid.length === tokens.length && valid.every((segment, index) =>
    spokenToken(segment.text) === spokenToken(tokens[index]) &&
    (index === 0 || valid[index - 1].end <= segment.start),
  )) {
    return valid.map(({ start, end }, index) => ({ word: tokens[index], start, end }));
  }

  const windows: Array<{ start: number; end: number }> = [];
  for (const seg of valid) {
    const prev = windows[windows.length - 1];
    if (prev && seg.start <= prev.end + 0.001) {
      prev.end = Math.max(prev.end, seg.end);
    } else {
      windows.push({ ...seg });
    }
  }

  const totalActive = windows.reduce((sum, w) => sum + (w.end - w.start), 0);
  if (totalActive <= 0) {
    return fallbackDurationSec && fallbackDurationSec > 0
      ? proportionalWords(text, fallbackDurationSec, 0)
      : [];
  }

  const weights = tokens.map(wordWeight);
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  const lastEnd = windows[windows.length - 1].end;

  const mapActive = (activeOffset: number, isEnd: boolean): number => {
    let remaining = Math.max(0, activeOffset);
    for (const win of windows) {
      const len = win.end - win.start;
      if (isEnd ? remaining <= len + 1e-9 : remaining < len - 1e-9) {
        return Math.min(win.end, win.start + remaining);
      }
      remaining -= len;
    }
    return lastEnd;
  };

  let cumWeight = 0;
  return tokens.map((word, index) => {
    const startActive = (cumWeight / totalWeight) * totalActive;
    cumWeight += weights[index];
    const endActive = index === tokens.length - 1 ? totalActive : (cumWeight / totalWeight) * totalActive;
    const start = mapActive(startActive, false);
    const end = index === tokens.length - 1 ? lastEnd : Math.min(lastEnd, Math.max(start + 0.04, mapActive(endActive, true)));
    return { word, start, end };
  });
}

export function generateAssSubtitles(options: AssCaptionOptions): string {
  const cleanText = options.text?.trim();
  const words = options.words?.length
    ? [...options.words]
    : cleanText
      ? options.segments?.length
        ? alignTextToSegments(cleanText, options.segments, options.durationSec)
        : options.durationSec && options.durationSec > 0
          ? proportionalWords(cleanText, options.durationSec)
          : []
      : options.segments?.length
        ? segmentsToWords(options.segments)
        : [];
  if (!words.length) return '';

  const chunks = chunkWords(words, options.maxWordsPerChunk ?? 3);
  if (!chunks.length) return '';

  const highlightColor = options.highlight === 'purple' ? COLOR_PURPLE : COLOR_YELLOW;
  const lines: string[] = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: 1080',
    'PlayResY: 1920',
    'WrapStyle: 2',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    `Style: CapCut,DejaVu Sans Bold,66,${COLOR_WHITE},${highlightColor},&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,6,2,2,80,80,420,1`,
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ];

  for (const chunk of chunks) {
    chunk.words.forEach((activeWord, activeIndex) => {
      const start = activeWord.start;
      const nextWord = chunk.words[activeIndex + 1];
      const end = Math.min(activeWord.end, nextWord?.start ?? chunk.end);
      if (formatAssTime(start) === formatAssTime(end) || end <= start) return;
      const rendered = chunk.words
        .map((entry, idx) => {
          const escaped = escapeAssText(entry.word);
          const color = idx === activeIndex ? highlightColor : COLOR_WHITE;
          return `{\\c${color}&}${escaped}`;
        })
        .join(' ');
      const prefix = activeIndex === 0 ? POP_IN_TAG : '';
      lines.push(`Dialogue: 0,${formatAssTime(start)},${formatAssTime(end)},CapCut,,0,0,0,,${prefix}${rendered}`);
    });
  }

  return lines.join('\n') + '\n';
}
