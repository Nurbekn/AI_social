export const REEL_FORMATS = {
  aura_grind: 'Aura / Builder Vibe. Late-night coding, rain on glass, glowing desk details, server lights and minimalist luxury. Use one or two punchy Uzbek lines about discipline or building, contrasted macro and wide shots, and room for the beat.',
  mind_blowing_fact: 'One surprising, verifiable AI or tech fact or real-world milestone. Use a bold physical visual metaphor and specific context. Never invent a statistic.',
  practical_hack: 'One concrete developer or AI workflow shortcut worth saving. Show the action and the time-saving payoff. Avoid trivial menu tours.',
  mini_story: 'A relatable three-beat digital-life story: setup, complication and payoff. Use human details, such as shipping at 2 AM.',
  future_vision: 'An explicitly speculative 2030 tech, AI or robotics scenario. Use high-contrast sci-fi realism and show what changes in everyday life.',
} as const;

export type ReelFormat = keyof typeof REEL_FORMATS;
export const REEL_FORMAT_IDS = Object.keys(REEL_FORMATS) as ReelFormat[];

export function isReelFormat(value: unknown): value is ReelFormat {
  return typeof value === 'string' && Object.hasOwn(REEL_FORMATS, value);
}
