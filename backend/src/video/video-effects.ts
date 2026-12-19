export const VIDEO_EFFECTS = ['none', 'opening_blur', 'cinema', 'rgb_glitch', 'colors_off'] as const;
export type VideoEffect = (typeof VIDEO_EFFECTS)[number];

export function isVideoEffect(value: unknown): value is VideoEffect {
  return (VIDEO_EFFECTS as readonly unknown[]).includes(value);
}
