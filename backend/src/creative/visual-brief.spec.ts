jest.mock('../database/database.service', () => ({ DatabaseService: class {} }));
jest.mock('../orchestration/market-workflow.service', () => ({ MarketWorkflowService: class {} }));

import { parseOwnerIntent } from '../atlas-command/owner-intent';
import {
  buildPhotojournalismBriefCriteria,
  PHOTOJOURNALISM_STYLE_RULES,
} from '../orchestration/visual-brief.service';
import { buildPhotorealisticFallbackPrompt } from './draft-image.service';
import {
  validateVisualBrief,
  visualOutput,
  type VisualBrief,
  type VisualWorkflow,
} from './visual-brief';

const brief: VisualBrief = {
  concept: 'An original schematic',
  objective: 'Explain the release',
  composition: 'Keep the main graphic centered',
  hierarchy: 'Lead with the core idea',
  typography: 'Use a clear sans serif',
  imagePrompt: 'A flat diagram with one strong focal point',
  branding: 'Logo in bottom-left safe area',
  watermark: 'Small bottom-right wordmark',
  altText: 'A three-step workflow',
  readability: 'Use high contrast and large mobile text',
  aspectRatio: '4:5',
  palette: ['#13456A', '#FFFFFF'],
  mediaSourceIds: ['source-a'],
};
const config: VisualWorkflow = {
  kind: 'visual-brief',
  draftId: 'draft',
  draftRevision: 1,
  brandRevision: 2,
  baseRevision: 1,
  aspectRatio: '4:5',
  mode: 'prompt',
  sources: [
    {
      id: 'source-a',
      title: 'Release',
      summary: 'Release notes',
      url: 'https://example.com',
      mediaUrls: ['https://example.com/guide.png'],
    },
  ],
};

it('validates composition, platform dimensions, palette and approved media references', () => {
  const validate = (value: unknown) =>
    validateVisualBrief(value, '4:5', ['source-a']);
  expect(validate(brief)).toEqual(brief);
  expect(validate({ ...brief, mediaSourceIds: [] }).mediaSourceIds).toEqual([]);
  expect(() => validate({ ...brief, aspectRatio: '1:1' })).toThrow();
  expect(() => validate({ ...brief, palette: ['white', '#123123'] })).toThrow();
  expect(() => validate({ ...brief, readability: '' })).toThrow();
  expect(() => validate({ ...brief, mediaSourceIds: ['invented'] })).toThrow();
  expect(() =>
    validate({
      ...brief,
      imageUrl: 'https://unapproved.example.com/generated.png',
    }),
  ).toThrow();
});

it('updates only the prompt in prompt regeneration and rejects extra fields', () => {
  expect(
    visualOutput('{"imagePrompt":"New graphic direction"}', config, brief),
  ).toEqual({ ...brief, imagePrompt: 'New graphic direction' });
  expect(() =>
    visualOutput(
      '{"imagePrompt":"A prompt","branding":"Changed"}',
      config,
      brief,
    ),
  ).toThrow();
});

it('recognizes visual preparation and image-prompt regeneration from Atlas', () => {
  const id = '1075fe78-a954-4e27-a46b-71bd2a823da1';
  expect(
    parseOwnerIntent(`Prepare a visual brief for draft ${id}`),
  ).toMatchObject({ action: 'prepareVisual', target: id });
  expect(parseOwnerIntent(`Rasm promptini qayta tayyorla ${id}`)).toMatchObject(
    { action: 'regenerateImagePrompt', target: id, uz: true },
  );
});

it('enforces 35mm documentary photojournalism style and bans neon/cyberpunk/3D CGI/SVG cards on FLUX.1 fallback', () => {
  const criteria = buildPhotojournalismBriefCriteria({
    name: 'FutbolUZ',
    keywords: ['football', 'stadium'],
    researchPriorities: { niche: 'European football news' },
  });
  expect(criteria).toContain(PHOTOJOURNALISM_STYLE_RULES);
  expect(criteria).toContain('35mm');
  expect(criteria).toContain('Reuters / The Verge / Bloomberg');
  expect(criteria).toContain('NO neon glow');
  expect(criteria).toContain('NO cyberpunk');
  expect(criteria).toContain('NO holograms');
  expect(criteria).toContain('NO 3D CGI');
  expect(criteria).toContain('gray SVG text-box cards');
  expect(criteria).toContain('FutbolUZ');

  const fallbackPrompt = buildPhotorealisticFallbackPrompt(
    '<b>NVIDIA</b> yangi chip chiqardi',
    '<i>Data center</i> yangiliklari',
    'AI & Hardware',
  );
  expect(fallbackPrompt).toContain('35mm f/1.8 documentary photojournalism');
  expect(fallbackPrompt).toContain('NVIDIA');
  expect(fallbackPrompt).toContain('no neon glow');
  expect(fallbackPrompt).toContain('no cyberpunk');
  expect(fallbackPrompt).not.toContain('<b>');
  expect(fallbackPrompt).not.toContain('<i>');
});
