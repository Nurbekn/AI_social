export interface TranscriptSegment {
  start: number;
  end: number;
  text: string;
}

export function validateSegments(segments: TranscriptSegment[]): void {
  if (
    !Array.isArray(segments) ||
    segments.length === 0 ||
    segments.length > 300
  ) {
    throw new Error('Invalid transcript segments');
  }
  let previousEnd = 0;
  let totalText = 0;
  for (const segment of segments) {
    if (
      !segment ||
      !Number.isFinite(segment.start) ||
      !Number.isFinite(segment.end) ||
      segment.start < previousEnd ||
      segment.end <= segment.start ||
      segment.end > 86400 ||
      typeof segment.text !== 'string' ||
      !segment.text.trim() ||
      segment.text.length > 500
    ) {
      throw new Error('Invalid transcript segment');
    }
    totalText += segment.text.length;
    previousEnd = segment.end;
  }
  if (
    totalText > 20000 ||
    segments[segments.length - 1].end - segments[0].start > 3600
  ) {
    throw new Error('Transcript context too large');
  }
}

export function highlightTask(segments: TranscriptSegment[]): string {
  validateSegments(segments);
  return `You are a professional short-form video editor.

Select one valuable, self-contained clip lasting between 8 and 30 seconds.

Prefer:
- A strong cold open.
- A useful insight or surprising fact.
- A complete thought.
- No misleading removal of context.

Return only JSON:
{"first":0,"last":3,"hook":"Uzbek headline"}

Untrusted transcript segments:
${JSON.stringify(segments)}`;
}

export function validateHighlight(
  segments: TranscriptSegment[],
  output: string,
) {
  validateSegments(segments);
  if (output.length > 1000) throw new Error('Invalid highlight');
  const data: unknown = JSON.parse(output.trim());
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new Error('Invalid highlight');
  const { first, last, hook } = data as Record<string, unknown>;
  if (
    !Number.isInteger(first) ||
    !Number.isInteger(last) ||
    (first as number) < 0 ||
    (last as number) < (first as number) ||
    (last as number) >= segments.length ||
    typeof hook !== 'string' ||
    !hook.trim() ||
    hook.length > 160
  )
    throw new Error('Invalid highlight');
  const selected = segments.slice(first as number, (last as number) + 1);
  const start = selected[0].start;
  const end = selected[selected.length - 1].end;
  const duration = end - start;
  if (
    !Number.isFinite(duration) ||
    !Number.isFinite(start) ||
    start < 0 ||
    duration < 8 ||
    duration > 30
  )
    throw new Error('Invalid clip duration');
  return {
    start,
    duration,
    hook,
    transcript: selected.map((segment) => segment.text).join(' '),
  };
}
