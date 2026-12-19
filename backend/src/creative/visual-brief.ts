import { BadRequestException } from '@nestjs/common';

export const visualBriefFields = {
  concept: 260,
  objective: 220,
  composition: 480,
  hierarchy: 280,
  typography: 240,
  imagePrompt: 850,
  branding: 240,
  watermark: 180,
  altText: 260,
  readability: 300,
} as const;

export type VisualBrief = Record<keyof typeof visualBriefFields, string> & {
  aspectRatio: '1:1' | '4:5';
  palette: string[];
  mediaSourceIds: string[];
};

export type VisualSource = {
  id: string;
  url: string;
  title: string;
  summary: string;
  mediaUrls: string[];
};

export interface VisualWorkflow {
  kind: 'visual-brief';
  draftId: string;
  draftRevision: number;
  brandRevision: number;
  baseRevision: number;
  aspectRatio: VisualBrief['aspectRatio'];
  mode: 'brief' | 'prompt';
  sources: VisualSource[];
}

function text(value: unknown, max: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max)
    throw new BadRequestException('Invalid visual brief text');
  return value.trim();
}

export function validateVisualBrief(
  input: unknown,
  aspectRatio: VisualBrief['aspectRatio'],
  mediaSources: string[],
): VisualBrief {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new BadRequestException('Expected a visual brief object');
  const record = input as Record<string, unknown>;
  const expected = [
    ...Object.keys(visualBriefFields),
    'aspectRatio',
    'palette',
    'mediaSourceIds',
  ];
  if (
    Object.keys(record).length !== expected.length ||
    expected.some((key) => !Object.hasOwn(record, key))
  )
    throw new BadRequestException('Unexpected or missing visual brief fields');
  if (record.aspectRatio !== aspectRatio)
    throw new BadRequestException(
      'Aspect ratio does not match the draft platform',
    );
  const { palette, mediaSourceIds } = record;
  if (
    !Array.isArray(palette) ||
    palette.length < 2 ||
    palette.length > 5 ||
    palette.some(
      (color: unknown) =>
        typeof color !== 'string' || !/^#[0-9a-f]{6}$/i.test(color),
    )
  )
    throw new BadRequestException('Use two to five hex colors');
  if (
    !Array.isArray(mediaSourceIds) ||
    mediaSourceIds.length > 3 ||
    new Set(mediaSourceIds).size !== mediaSourceIds.length ||
    mediaSourceIds.some(
      (id: unknown) => typeof id !== 'string' || !mediaSources.includes(id),
    )
  )
    throw new BadRequestException(
      'Select only supplied source-media references',
    );
  const fields = Object.fromEntries(
    Object.entries(visualBriefFields).map(([key, limit]) => [
      key,
      text(record[key], limit),
    ]),
  ) as Record<keyof typeof visualBriefFields, string>;
  return {
    ...fields,
    aspectRatio,
    palette: palette as string[],
    mediaSourceIds: mediaSourceIds as string[],
  };
}

export function validateImagePrompt(input: unknown) {
  return text(input, visualBriefFields.imagePrompt);
}

export function visualOutput(
  output: string,
  config: VisualWorkflow,
  base?: VisualBrief,
) {
  const parsed: unknown = JSON.parse(output);
  const allowed = config.sources
    .filter(({ mediaUrls }) => mediaUrls.length)
    .map(({ id }) => id);
  if (config.mode === 'brief')
    return validateVisualBrief(parsed, config.aspectRatio, allowed);
  if (
    !base ||
    !parsed ||
    typeof parsed !== 'object' ||
    Object.keys(parsed).length !== 1 ||
    !('imagePrompt' in parsed)
  )
    throw new BadRequestException('Expected an imagePrompt object');
  return { ...base, imagePrompt: validateImagePrompt(parsed.imagePrompt) };
}

export function visualDeliverableSchema(config: VisualWorkflow) {
  const text = (limit: number) => ({ type: 'string', description: `Nonempty text with up to ${limit} characters.` });
  const mediaIds = config.sources.filter(({ mediaUrls }) => mediaUrls.length).map(({ id }) => id);
  const properties = config.mode === 'prompt' ? { imagePrompt: text(visualBriefFields.imagePrompt) } : {
    ...Object.fromEntries(Object.entries(visualBriefFields).map(([key, limit]) => [key, text(limit)])),
    aspectRatio: { type: 'string', enum: [config.aspectRatio] },
    palette: { type: 'array', items: { type: 'string', description: 'Six-digit hex color starting with #.' }, minItems: 2, maxItems: 5 },
    mediaSourceIds: {
      type: 'array',
      items: { type: 'string', ...(mediaIds.length ? { enum: mediaIds } : {}) },
      maxItems: Math.min(3, mediaIds.length),
    },
  };
  return { type: 'object', properties, required: Object.keys(properties), additionalProperties: false };
}
