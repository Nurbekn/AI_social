import { editorialOutput, shortlistTranscript } from './studio-editorial';
import { captions, importSubtitles } from './studio-spec';

describe('Creative Studio transcript selection', () => {
  it('shortlists bounded windows across a long source and rejects cuts joining distant excerpts', () => {
    const cues = captions(
      Array.from({ length: 180 }, (_, index) => ({
        start: index * 10,
        end: index * 10 + 8,
        text: 'This excerpt explains how to verify a technical claim using reliable documentation.',
      })),
      1800,
    );
    const shortlist = shortlistTranscript(cues);
    expect(shortlist.some((cue) => cue.start < 600)).toBe(true);
    expect(shortlist.some((cue) => cue.start >= 600 && cue.start < 1200)).toBe(
      true,
    );
    expect(shortlist.some((cue) => cue.start >= 1200)).toBe(true);
    expect(shortlist.length).toBeLessThan(15);

    const first = 0;
    const last = shortlist.length - 1;
    const metadata = {
      topic: 'Topic',
      reason: 'Reason',
      hook: 'Hook',
      editing: 'Keep context',
      translation: 'Uzbek',
    };
    expect(() =>
      editorialOutput(
        'highlights',
        JSON.stringify([{ first, last, ...metadata }]),
        shortlist,
        'instagram',
      ),
    ).toThrow('continuous transcript window');
    const valid = editorialOutput(
      'highlights',
      JSON.stringify([{ first, last: first, ...metadata }]),
      shortlist,
      'instagram',
    );
    expect(valid.candidates?.[0].excerpts).toEqual([shortlist[0]]);
  });

  it('accepts VTT voice labels and rejects invalid timing and overlapping text', () => {
    expect(
      importSubtitles(
        'WEBVTT\n\nNOTE metadata\n\n00:00.000 --> 00:02.000\n<v Host>Oʻzbekcha</v>\n',
        10,
      ),
    ).toEqual([{ start: 0, end: 2, text: 'Oʻzbekcha', speaker: 'Host' }]);
    expect(() =>
      importSubtitles('1\n00:00:62,000 --> 00:01:03,000\nInvalid', 120),
    ).toThrow('Invalid subtitle clock');
    expect(() =>
      importSubtitles(
        '1\n00:00:01,000 --> 00:00:03,000\nOne\n\n2\n00:00:02,000 --> 00:00:04,000\nTwo',
        6,
      ),
    ).toThrow('overlap');
  });
});

it('keeps a word split at a Whisper cue boundary without accepting it in owner subtitles', () => {
  const text = [
    '1\n00:00:00,000 --> 00:00:04,000\nRecord the',
    '2\n00:00:04,000 --> 00:00:04,000\nchange.',
  ].join('\n\n');
  expect(importSubtitles(text, 4.1, true)).toEqual([
    { start: 0, end: 4, text: 'Record the change.', speaker: '' },
  ]);
  expect(() => importSubtitles(text, 4.1)).toThrow();
});
