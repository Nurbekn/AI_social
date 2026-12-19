import {
  carousel,
  captions,
  invalid,
  record,
  string,
  type Captions,
} from './studio-spec';

export const carouselAgents = [
  [
    'strategy',
    'content-strategist',
    'Choose a distinctive narrative, audience value, opening, conclusion and a justified two to six slide count.',
  ],
  [
    'copy',
    'copywriter',
    'Write concise, distinct slide copy using the approved strategy. Keep material facts and technical terms grounded in the supplied draft.',
  ],
  [
    'design',
    'designer',
    'Turn the copy into layout JSON. Use layout choices for the content and respect text limits.',
  ],
] as const;

export const carouselOutput =
  '{"theme":"technology|minimal|creative","format":"square|portrait","slides":[{"title":"up to 58 characters","subtitle":"up to 150 characters","layout":"editorial|comparison|diagram","labels":["short label for each comparison or diagram item"]}]}';

export function editorialOutput(
  stage: 'carousel' | 'highlights' | 'translation' | 'storyboard',
  output: string,
  transcript: Captions,
  platform: string,
  duration = 0,
  target?: { base: ReturnType<typeof carousel>; index: number },
) {
  const parsed: unknown = JSON.parse(output);
  if (stage === 'carousel') {
    const updated = target ? record(parsed) : null;
    const spec =
      target && updated
        ? carousel({
            ...target.base,
            slides: target.base.slides.map((slide, index) =>
              index === target.index
                ? {
                    ...updated,
                    imageId: slide.imageId,
                    ...(slide.imageId ? { layout: 'image' } : {}),
                  }
                : slide,
            ),
          })
        : carousel(parsed);
    if (
      !target &&
      spec.slides.some(
        (slide) =>
          slide.imageId || slide.layout === 'image' || slide.layout === 'chart',
      )
    )
      invalid('Use local layouts. The owner can select images after review.');
    if (target && spec.slides[target.index].layout === 'chart')
      invalid('Chart data is supplied by the owner');
    return { spec };
  }
  if (stage === 'storyboard') {
    const value = record(parsed);
    const onScreen = captions(value.onScreen, duration);
    if (
      !onScreen.length ||
      onScreen.length > 8 ||
      onScreen.some(
        (cue) =>
          cue.text.length > 84 || cue.text.length / (cue.end - cue.start) > 25,
      )
    )
      invalid('Use up to eight short readable storyboard captions');
    return {
      onScreen,
      notes: string(value.notes, 1000),
      narration: string(value.narration ?? '', 500, true),
    };
  }
  if (!Array.isArray(parsed) || !parsed.length)
    invalid('Expected a list of editorial results');
  if (stage === 'translation') {
    if (parsed.length !== transcript.length)
      invalid('Return one translation per source cue');
    return {
      translation: transcript.map((cue, index) => ({
        ...cue,
        text: string(parsed[index], 500),
      })),
    };
  }
  if (parsed.length > 5) invalid('Return at most five clips');
  const ranges = new Set<string>();
  const candidates = parsed.map((value: unknown) => {
    const { first, last, topic, reason, hook, editing, translation, coldOpenCue } =
      record(value);
    if (
      typeof first !== 'number' ||
      typeof last !== 'number' ||
      !Number.isInteger(first) ||
      !Number.isInteger(last) ||
      first < 0 ||
      last < first ||
      last >= transcript.length
    )
      invalid('Use valid consecutive source cue indexes');
    const selected = transcript.slice(first, last + 1);
    if (
      selected.some(
        (cue, index) => index > 0 && cue.start - selected[index - 1].end > 5,
      )
    )
      invalid('Select excerpts from a single continuous transcript window');
    const start = selected[0].start;
    const end = selected[selected.length - 1].end;
    if (end - start < 3 || end - start > 90 || ranges.has(`${start}:${end}`))
      invalid('Use distinct clip ranges of 3 to 90 seconds');
    const opening = typeof coldOpenCue === 'number' && Number.isInteger(coldOpenCue) &&
      coldOpenCue > first && coldOpenCue <= last ? transcript[coldOpenCue] : undefined;
    const coldOpen = opening && opening.end - opening.start >= 0.25 && opening.end - opening.start <= 5
      ? { start: opening.start, end: opening.end }
      : undefined;
    ranges.add(`${start}:${end}`);
    return {
      start,
      end,
      excerpts: selected,
      ...(coldOpen ? { coldOpen } : {}),
      platform,
      topic: string(topic, 120),
      reason: string(reason, 400),
      hook: string(hook, 160),
      editing: string(editing, 500),
      translation: string(translation, 200),
    };
  });
  return { candidates };
}

export function transcriptWindow(transcript: Captions, offset: number) {
  const selected: Captions = [];
  let length = 0;
  for (const cue of transcript.slice(offset, offset + 30)) {
    length += JSON.stringify(cue).length;
    if (length > 1600) break;
    selected.push(cue);
  }
  if (!selected.length)
    invalid('Import a timestamped transcript and use a valid cue offset');
  return selected;
}

export function shortlistTranscript(transcript: Captions) {
  if (!transcript.length) invalid('Import a timestamped transcript first');
  const extent = transcript[transcript.length - 1].end - transcript[0].start;
  if (extent <= 35) return transcriptWindow(transcript, 0);
  const windows: { selected: Captions; score: number }[][] = [[], [], []];
  for (let first = 0; first < transcript.length; first++) {
    const selected: Captions = [];
    let bytes = 0;
    const start = transcript[first].start;
    for (const cue of transcript.slice(first, first + 12)) {
      if (
        cue.end - start > 45 ||
        (selected.length && cue.start - selected[selected.length - 1].end > 5)
      )
        break;
      bytes += Buffer.byteLength(JSON.stringify(cue));
      if (bytes > 480) break;
      selected.push(cue);
    }
    const length = (selected.at(-1)?.end ?? start) - start;
    if (length < 5) continue;
    const words = selected.flatMap(
      (cue) => cue.text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [],
    );
    const distinct = new Set(words.filter((word) => word.length > 3));
    if (!distinct.size) continue;
    const section = Math.min(
      2,
      Math.floor((3 * (start - transcript[0].start)) / extent),
    );
    const score =
      distinct.size * (distinct.size / Math.max(1, words.length)) +
      Math.min(length, 25) / 10;
    windows[section].push({ selected, score });
  }
  const picks: Captions = [];
  for (const section of windows) {
    const seen = picks.at(-1)?.end ?? -1;
    const best = section
      .filter((window) => window.selected[0].start > seen + 5)
      .sort((first, second) => second.score - first.score)[0];
    if (best) picks.push(...best.selected);
  }
  return picks.length ? picks : transcriptWindow(transcript, 0);
}
