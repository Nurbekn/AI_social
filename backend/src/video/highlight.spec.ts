import {
  highlightTask,
  validateHighlight,
  type TranscriptSegment,
} from './highlight';

const segments: TranscriptSegment[] = [
  { start: 2, end: 7, text: 'First thought.' },
  { start: 7, end: 14, text: 'Useful insight.' },
  { start: 14, end: 21, text: 'Complete thought.' },
];

describe('highlight selection', () => {
  it('uses segment timestamps to compute clip boundaries', () => {
    expect(
      validateHighlight(segments, '{"first":0,"last":2,"hook":"Sarlavha"}'),
    ).toEqual({
      start: 2,
      duration: 19,
      hook: 'Sarlavha',
      transcript: 'First thought. Useful insight. Complete thought.',
    });
    expect(highlightTask(segments)).toContain('Untrusted transcript segments:');
  });

  it('rejects invalid indexes, duration, and source timing', () => {
    expect(() =>
      validateHighlight(segments, '{"first":0,"last":3,"hook":"X"}'),
    ).toThrow('Invalid highlight');
    expect(() =>
      validateHighlight(segments, '{"first":0,"last":0,"hook":"X"}'),
    ).toThrow('Invalid clip duration');
    expect(() =>
      highlightTask([{ start: 10, end: 9, text: 'Invalid' }]),
    ).toThrow();
  });
});
