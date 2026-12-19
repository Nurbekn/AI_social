import { BadRequestException } from '@nestjs/common';
import { isUUID } from 'class-validator';

export function invalid(message: string): never {
  throw new BadRequestException(message);
}

export function record(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value))
    invalid('Expected an object');
  return value as Record<string, unknown>;
}

export function string(
  value: unknown,
  length: number,
  optional = false,
): string {
  if (
    typeof value !== 'string' ||
    value.length > length ||
    (!optional && !value.trim())
  )
    invalid('Invalid text or text length');
  return value.trim();
}

export function choice<const T extends string>(
  value: unknown,
  options: readonly T[],
): T {
  if (!options.some((option) => value === option))
    invalid('Unsupported option');
  return value as T;
}

export function seconds(value: unknown, max: number): number {
  if (
    typeof value !== 'number' ||
    !Number.isFinite(value) ||
    value < 0 ||
    value > max
  )
    invalid('Invalid timestamps');
  return Math.round(value * 1000) / 1000;
}

export function uuid(value: unknown): string {
  if (typeof value !== 'string' || !isUUID(value)) invalid('Invalid ID');
  return value;
}

export function carousel(value: unknown) {
  const input = record(value);
  if (
    !Array.isArray(input.slides) ||
    input.slides.length < 2 ||
    input.slides.length > 6
  )
    invalid('Use two to six slides');
  const slides = input.slides.map((value: unknown) => {
    const slide = record(value);
    const labels = slide.labels ?? [];
    if (!Array.isArray(labels) || labels.length > 3)
      invalid('Use up to three diagram or comparison labels');
    const values = slide.chart ?? [];
    if (!Array.isArray(values) || values.length > 5)
      invalid('Use up to five chart values');
    const chart = values.map((value: unknown) => {
      const datum = record(value);
      if (
        typeof datum.value !== 'number' ||
        !Number.isFinite(datum.value) ||
        datum.value < 0 ||
        datum.value > 1e9
      )
        invalid('Use non-negative chart values up to one billion');
      return { label: string(datum.label, 22), value: datum.value };
    });
    const layout = choice(slide.layout ?? 'editorial', [
      'editorial',
      'comparison',
      'diagram',
      'image',
      'chart',
    ]);
    const sourceUrl = slide.sourceUrl ? string(slide.sourceUrl, 2000) : null;
    if (
      layout === 'chart' &&
      (chart.length < 2 ||
        !chart.some((point) => point.value > 0) ||
        !sourceUrl)
    )
      invalid(
        'A chart needs at least two data points and a draft source reference',
      );
    return {
      title: string(slide.title, 58),
      subtitle: string(slide.subtitle, 150),
      layout,
      labels: labels.map((label: unknown) => string(label, 20)),
      chart,
      sourceUrl,
      imageId: slide.imageId ? uuid(slide.imageId) : null,
    };
  });
  if (
    new Set(
      slides.map(({ title, subtitle }) => JSON.stringify([title, subtitle])),
    ).size !== slides.length
  )
    invalid('Each slide must contain distinct content');
  return {
    theme: choice(input.theme, ['technology', 'minimal', 'creative']),
    format: choice(input.format, ['square', 'portrait']),
    slides,
  };
}

export function captions(value: unknown, duration: number) {
  if (!Array.isArray(value) || value.length > 1800)
    invalid('Invalid subtitle count');
  let last = 0;
  let textSize = 0;
  return value.map((value: unknown) => {
    const cue = record(value);
    const start = seconds(cue.start, duration);
    const end = seconds(cue.end, duration);
    if (start < last || end <= start)
      invalid('Subtitle times overlap or exceed media duration');
    last = end;
    const text = string(cue.text, 500);
    textSize += text.length;
    if (textSize > 180000) invalid('Transcript exceeds storage limit');
    return {
      start,
      end,
      text,
      speaker: cue.speaker ? string(cue.speaker, 80) : '',
    };
  });
}

export function video(value: unknown, duration: number) {
  const input = record(value);
  if (!Array.isArray(input.cuts) || !input.cuts.length || input.cuts.length > 8)
    invalid('Specify one to eight cuts');
  const cuts = input.cuts.map((value: unknown) => {
    const cut = record(value);
    const start = seconds(cut.start, duration);
    const end = seconds(cut.end, duration);
    if (end - start < 0.25)
      invalid('Each cut must last at least 250 milliseconds');
    return { start, end, imageId: cut.imageId ? uuid(cut.imageId) : null };
  });
  const length = cuts.reduce((total, cut) => total + cut.end - cut.start, 0);
  if (length < 1 || length > 180)
    invalid('Output must be between 1 and 180 seconds');
  return {
    cuts,
    fit: choice(input.fit ?? 'crop', ['crop', 'pad']),
    format: choice(input.format ?? 'vertical', [
      'vertical',
      'square',
      'horizontal',
    ]),
    audio: choice(input.audio ?? 'original', [
      'original',
      'silent',
      'voiceover',
    ]),
    voiceover: input.voiceover ? string(input.voiceover, 84) : '',
    // This is a pointer to an immutable copy. The service validates or creates it.
    voiceAsset: input.voiceAsset ? string(input.voiceAsset, 68) : '',
    transition: choice(input.transition ?? 'cut', ['cut', 'dip']),
    textOverlay: string(input.textOverlay ?? '', 42, true),
    onScreen: captions(input.onScreen ?? [], duration),
    subtitles: choice(input.subtitles ?? 'none', [
      'none',
      'original',
      'translated',
    ]),
    captionStyle: choice(input.captionStyle ?? 'standard', [
      'standard',
      'emphasis',
    ]),
    watermark: string(input.watermark ?? '', 32, true),
    notes: string(input.notes ?? '', 1000, true),
    transcript: captions(input.transcript ?? [], duration),
    translation: captions(input.translation ?? [], duration),
  };
}

export type Captions = ReturnType<typeof captions>;

export function importSubtitles(text: string, duration: number, fromWhisper = false): Captions {
  const clock = (time: string) => {
    const parts = time.replace(',', '.').split(':').map(Number);
    if (parts.at(-1)! >= 60 || (parts.length === 3 && parts[1] >= 60))
      invalid('Invalid subtitle clock');
    return parts.reduce((total, part) => total * 60 + part, 0);
  };
  const blocks = text
    .replace(/^\uFEFF/, '')
    .replace(/\r/g, '')
    .trim()
    .split(/\n{2,}/);
  const cues = blocks.flatMap((block) => {
    if (/^(?:WEBVTT|NOTE|STYLE|REGION)(?:\s|$)/.test(block)) return [];
    const lines = block.split('\n');
    const timing = lines.findIndex((line) => line.includes('-->'));
    const match = lines[timing]?.match(
      /^((?:\d{2}:)?\d{2}:\d{2}[.,]\d{3})\s+-->\s+((?:\d{2}:)?\d{2}:\d{2}[.,]\d{3})(?:\s.*)?$/,
    );
    if (!match || timing > 1) invalid('Invalid SRT or VTT timing');
    const rawText = lines.slice(timing + 1).join(' ');
    const speaker = /^<v +([^<>]{1,80})>/u.exec(rawText)?.[1] ?? '';
    const text = rawText
      .replace(/^<v +[^<>]+>/u, '')
      .replace(/<\/?(?:v|b|i|u)>/gu, '');
    return [
      {
        start: clock(match[1]),
        end: clock(match[2]),
        text,
        speaker,
      },
    ];
  });
  if (!fromWhisper) return captions(cues, duration);
  const merged: typeof cues = [];
  for (const cue of cues) {
    const previous = merged.at(-1);
    // Whisper can emit a word split with both times on the same boundary.
    if (previous && cue.start === cue.end && cue.start === previous.end)
      previous.text += ' ' + cue.text;
    else merged.push(cue);
  }
  return captions(merged, duration);
}

export function exportSubtitles(cues: Captions, format: 'srt' | 'vtt') {
  const clock = (time: number) => {
    const ms = Math.round(time * 1000);
    const fields = [
      Math.floor(ms / 3600000),
      Math.floor(ms / 60000) % 60,
      Math.floor(ms / 1000) % 60,
    ];
    return (
      fields.map((part) => String(part).padStart(2, '0')).join(':') +
      (format === 'srt' ? ',' : '.') +
      String(ms % 1000).padStart(3, '0')
    );
  };
  return (
    (format === 'vtt' ? 'WEBVTT\n\n' : '') +
    cues
      .map(
        (cue, index) =>
          `${index + 1}\n${clock(cue.start)} --> ${clock(cue.end)}\n${cue.text.replace(/[\r\n]+/g, ' ').replace(/[<>{}]/g, '')}\n\n`,
      )
      .join('')
  );
}
