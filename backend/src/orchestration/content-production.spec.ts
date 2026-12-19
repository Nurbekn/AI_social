import { parseOwnerIntent } from '../atlas-command/owner-intent';
import {
  parseProduction,
  type ContentProductionWorkflow,
} from './content-production';

const id = '1075fe78-a954-4e27-a46b-71bd2a823da1';
const config: ContentProductionWorkflow = {
  kind: 'content-production',
  opportunityId: id,
  sourceWorkflowId: id,
  sourceIds: ['source-a', 'source-b'],
  brandRevision: 1,
  channel: 'telegram',
  language: 'uz',
  topic: 'Toolkit',
  brief: '{}',
};
const copy = {
  hook: 'A truthful opening',
  body: 'Read the release notes.',
  sourceIds: ['source-a'],
};

it('parses English and Uzbek preparation commands and rejects unsupported channels', () => {
  expect(
    parseOwnerIntent(
      `Prepare content for opportunity ${id} on Instagram in English`,
    ),
  ).toMatchObject({
    action: 'marketPrepare',
    target: id,
    channel: 'instagram',
    language: 'en',
    uz: false,
  });
  expect(
    parseOwnerIntent(
      `Imkoniyat ${id} uchun Telegram kontentini o‘zbekcha tayyorla`,
    ),
  ).toMatchObject({
    action: 'marketPrepare',
    target: id,
    channel: 'telegram',
    language: 'uz',
    uz: true,
  });
  expect(
    parseOwnerIntent(
      `Prepare content for opportunity ${id} on TikTok in English`,
    ).target,
  ).toBeUndefined();
});

it('accepts only stage-specific editorial fields and original source IDs', () => {
  const parse = (artifact: unknown, key = 'editorial-copy') =>
    parseProduction(JSON.stringify(artifact), key, config);
  expect(parse(copy)).toEqual(copy);
  expect(
    parse(
      {
        angle: 'A useful example',
        hook: 'Try it',
        outline: 'Use the docs',
        sourceIds: ['source-b'],
      },
      'editorial-plan',
    ).sourceIds,
  ).toEqual(['source-b']);
  expect(() => parse(copy, 'editorial-plan')).toThrow();
  expect(() => parse({ ...copy, sourceIds: ['invented'] })).toThrow();
  expect(() => parse({ ...copy, sourceIds: [] })).toThrow();
  expect(() =>
    parse({ ...copy, sourceIds: ['source-a', 'source-a'] }),
  ).toThrow();
  expect(() => parse({ ...copy, action: 'publish' })).toThrow();
});

it('enforces platform copy limits including the hook', () => {
  const artifact = JSON.stringify({ ...copy, body: 'a'.repeat(1050) });
  expect(() => parseProduction(artifact, 'editorial-copy', config)).toThrow();
  expect(
    parseProduction(artifact, 'editorial-copy', {
      ...config,
      channel: 'instagram',
    }).body,
  ).toHaveLength(1050);
});
