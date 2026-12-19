import type { Evidence } from './market-workflow.service';

export type EditorialChannel = 'telegram' | 'instagram';
export const mediaChoices = ['text', 'source-image', 'image', 'ai-image', 'carousel', 'video'] as const;
export type SelectedMedia = (typeof mediaChoices)[number];
export type ContentMedia = 'auto' | SelectedMedia;

export function mediaForChannel(format: string, channel: EditorialChannel): SelectedMedia {
  const normalized = format.trim().toLowerCase();
  if (normalized === 'reels') return 'video';
  if (normalized === 'text' && channel === 'instagram') return 'image';
  return mediaChoices.find(choice => choice === normalized) ?? 'image';
}

function availableMedia(channel: EditorialChannel) {
  // Owner ideas have no licensed media, and no production inference adapter is verified.
  return channel === 'instagram' ? ['image', 'carousel', 'video'] : ['text', 'image', 'carousel', 'video'];
}
export type OwnerProductionInput = { idea: string; media?: ContentMedia } | { draftId: string };

export type EditorialLanguage = 'uz' | 'en';

export interface ContentProductionWorkflow {
  kind: 'content-production';
  opportunityId?: string;
  sourceWorkflowId?: string;
  origin?: 'idea' | 'draft';
  inputDraftId?: string;
  sourceUrls?: string[];
  communityEvidence?: Array<Pick<Evidence, keyof Evidence>>;
  sourceIds: string[];
  brandRevision: number;
  channel: EditorialChannel;
  language: EditorialLanguage;
  topic: string;
  media?: ContentMedia;
  ownerReview?: boolean;
  reviewedMedia?: SelectedMedia;
  selectMedia?: boolean;
  brief: string;
}

export function parseProduction(
  output: string,
  stage: string,
  config: ContentProductionWorkflow,
) {
  const value = JSON.parse(output) as Record<string, unknown> | null;
  const strategy = stage === 'editorial-plan';
  const fields = strategy ? ['angle', 'hook', 'outline'] : ['body', 'hook'];
  const chooseMedia = strategy && config.selectMedia;
  const expected = [...fields, 'sourceIds', ...(chooseMedia ? ['media'] : [])].sort().join(',');
  const validText = (text: unknown, limit: number) =>
    typeof text === 'string' && text.trim() && text.length <= limit;
  if (
    !value ||
    (strategy && output.length > 1100) ||
    Object.keys(value).sort().join(',') !== expected ||
    !validText(value.hook, 180) ||
    (chooseMedia && (typeof value.media !== 'string' || !availableMedia(config.channel).includes(value.media))) ||
    (strategy &&
      (!validText(value.angle, 180) || !validText(value.outline, 300))) ||
    (!strategy &&
      !validText(
        value.body,
        (config.channel === 'telegram' ? 1024 : 2200) -
          String(value.hook).trim().length -
          2,
      )) ||
    !Array.isArray(value.sourceIds) ||
    (config.sourceIds.length > 0 && !value.sourceIds.length) ||
    new Set(value.sourceIds).size !== value.sourceIds.length ||
    value.sourceIds.some((id: string) => !config.sourceIds.includes(id))
  )
    throw new Error('Invalid editorial structure or evidence references');
  return {
    hook: String(value.hook).trim(),
    ...(chooseMedia ? { media: value.media as SelectedMedia } : {}),
    body: typeof value.body === 'string' ? value.body.trim() : '',
    sourceIds: value.sourceIds as string[],
  };
}

export function productionDeliverableSchema(stage: string, config: ContentProductionWorkflow) {
  const text = (maxLength: number) => ({ type: 'string', description: `Nonempty text, at most ${maxLength} characters.` });
  const properties = {
    hook: text(180),
    ...(stage === 'editorial-plan'
      ? { angle: text(180), outline: text(300), ...(config.selectMedia ? {
          media: { type: 'string', enum: availableMedia(config.channel) },
        } : {}) }
      : { body: text(config.channel === 'telegram' ? 1022 : 2198) }),
    sourceIds: {
      type: 'array',
      items: { type: 'string', ...(config.sourceIds.length ? { enum: config.sourceIds } : {}) },
      minItems: config.sourceIds.length ? 1 : 0,
      maxItems: config.sourceIds.length,
    },
  };
  return {
    type: 'object',
    properties,
    required: Object.keys(properties),
    additionalProperties: false,
    ...(stage === 'editorial-copy' && config.channel === 'telegram'
      ? { description: 'The hook and body separated by a blank line must fit in 1024 characters.' }
      : {}),
  };
}
