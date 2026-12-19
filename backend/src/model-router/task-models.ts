export type TaskKind =
  | 'short_text'
  | 'chat'
  | 'comment'
  | 'writing'
  | 'analysis'
  | 'strategy'
  | 'translation'
  | 'video_highlight'
  | 'video_script';

export const GOOGLE_MODELS = {
  gemma31: 'Gemma 4 31B',
  gemma26: 'Gemma 4 26B',
  flash31: 'Gemini 3.1 Flash Lite',
  flash35: 'Gemini 3.5 Flash Lite',
  flash36: 'Gemini 3.6 Flash',
  flash38: 'Gemini 3.8 Flash',
  hydrogen: 'Gemini 4 Hydrogen',
  flash3: 'Gemini 3 Flash',
  flash25: 'Gemini 2.5 Flash Lite',
} as const;

type GoogleSlot = keyof typeof GOOGLE_MODELS;

export const TASK_ROUTES: Record<TaskKind, GoogleSlot[]> = {
  short_text: ['gemma31', 'flash35'],
  chat: ['flash31', 'flash35'],
  comment: ['flash31', 'flash35'],
  writing: ['flash35', 'flash31'],
  analysis: ['flash38', 'flash36', 'flash35'],
  strategy: ['hydrogen', 'flash38', 'flash35'],
  translation: ['flash35', 'flash31'],
  video_highlight: ['flash38', 'flash36', 'hydrogen', 'flash35'],
  video_script: ['flash35', 'flash36', 'flash38'],
};

export const TASK_LABELS: Record<TaskKind, string> = {
  short_text: 'Oddiy matn va saralash',
  chat: 'Suhbat',
  comment: 'Kommentariya',
  writing: 'Professional kontent',
  analysis: 'Tadqiqot va tahlil',
  strategy: 'Strategiya va murakkab qarorlar',
  translation: 'Tarjima va subtitrlar',
  video_highlight: 'Video highlight va Cold Open',
  video_script: 'Video ssenariysi',
};

type GoogleModel = {
  id: string;
  name: string;
};

function normalize(value: string) {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

export function googleModelOrder(
  task: TaskKind,
  available: GoogleModel[],
): string[] {
  return [...new Set(
    TASK_ROUTES[task].flatMap(slot => {
      const override =
        process.env[`GEMINI_ROUTE_${slot.toUpperCase()}`];

      const expected = normalize(GOOGLE_MODELS[slot]);

      const model = available.find(item =>
        override
          ? item.id === override
          : normalize(item.name) === expected ||
            normalize(item.id.replace(/^models\//, '')) === expected
      );

      return model ? [model.id] : [];
    })
  )];
}

export function taskForAgent(
  catalogKey?: string | null,
): TaskKind {
  switch (catalogKey) {
    case 'research':
    case 'trend-analyst':
    case 'growth-analyst':
      return 'analysis';

    case 'content-strategist':
      return 'strategy';

    default:
      return 'writing';
  }
}

export function isBlockedGptModel(
  slug: string,
  displayName = '',
): boolean {
  return /astra/i.test(`${slug} ${displayName}`);
}

export function isAllowedGptModel(
  slug: string,
  displayName = '',
): boolean {
  if (isBlockedGptModel(slug, displayName)) {
    return false;
  }

  const allowed = (
    process.env.GPT_ALLOWED_MODELS ?? ''
  )
    .split(',')
    .map(value => value.trim())
    .filter(Boolean);

  return /^gpt-/i.test(slug) && allowed.includes(slug);
}

export function gptModelOrder(
  task: TaskKind,
): string[] {
  const preferred =
    process.env[`GPT_ROUTE_${task.toUpperCase()}`];

  return [...new Set([
    preferred,
    process.env.GPT_MODEL,
    ...(process.env.GPT_ALLOWED_MODELS ?? '').split(','),
  ]
    .filter((value): value is string => !!value?.trim())
    .map(value => value.trim())
    .filter(value => isAllowedGptModel(value)))];
}
