export interface TechTunezVisualStyle {
  id: string;
  label: string;
  direction: string;
}

export const TECHTUNEZ_VISUAL_STYLES: readonly TechTunezVisualStyle[] = [
  {
    id: 'dark-neon-studio',
    label: 'Dark Neon Studio',
    direction:
      'Dark Neon Studio editorial tech aesthetic, deep navy-charcoal background (#0f1220), subtle purple (#7c5cff) and cyan neon rim lighting, crisp studio lighting, shallow depth of field.',
  },
  {
    id: 'clean-minimal-editorial',
    label: 'Clean Minimal Editorial',
    direction:
      'Clean Minimal Editorial tech aesthetic, matte light gray and silver studio lighting, crisp flagship product-photo aesthetic, soft diffused shadows, refined minimal backdrop.',
  },
  {
    id: 'warm-cinematic-workspace',
    label: 'Warm Cinematic Workspace',
    direction:
      'Warm Cinematic Workspace aesthetic, moody tungsten desk lamp, rich amber-and-shadow contrast, shallow depth of field, cozy evening realism, natural 35mm film grain.',
  },
  {
    id: '3d-glassmorphism-abstract',
    label: '3D Glassmorphism Abstract',
    direction:
      '3D Glassmorphism Abstract aesthetic, translucent frosted glass geometry, subtle glowing AI nodes and silicon chips, soft volumetric gradients, sleek ultra-clean lighting.',
  },
  {
    id: 'macro-tech-detail',
    label: 'Macro Tech Detail',
    direction:
      'Macro Tech Detail photography, tight close-up of mechanical keyboard switches, smartphone camera lens, server rack LEDs, or crisp optical reflections, razor-sharp focal plane.',
  },
  {
    id: 'high-contrast-duotone-poster',
    label: 'High-Contrast Duotone Poster',
    direction:
      'High-Contrast Duotone Poster aesthetic, bold modern two-tone palette (emerald and charcoal, or cobalt and coral), dramatic sculptural lighting, striking graphic silhouette.',
  },
] as const;

export const TECHTUNEZ_IMAGE_GUARDRAILS =
  'Frame closer with balanced headroom (avoid excessive empty top margin). Match the visual subject directly to the topic — never default to a generic developer sitting at two monitors. Strictly NO text, NO letters, NO numbers, NO misspelled or garbled AI text, NO watermarks, NO logos, NO cheap flat clipart.';

export const TECHTUNEZ_VISUAL_STYLE = buildTechTunezStyleSuffix(TECHTUNEZ_VISUAL_STYLES[0]);

export function normalizeBrandCasing(value: string): string {
  return value.replace(/\btechtunez\b/gi, 'TechTunez');
}

export function buildTechTunezStyleSuffix(style: TechTunezVisualStyle): string {
  return `${style.direction} ${TECHTUNEZ_IMAGE_GUARDRAILS}`;
}

export function detectStyleId(prompt?: string | null): string | undefined {
  if (!prompt) return undefined;
  const lower = prompt.toLowerCase();
  return TECHTUNEZ_VISUAL_STYLES.find(
    (style) => lower.includes(style.label.toLowerCase()) || lower.includes(style.id),
  )?.id;
}

const lastUsedByKey = new Map<string, string>();

function hashSeed(seed: string): number {
  let hash = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    hash ^= seed.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

export function pickTechTunezStyle(options?: {
  key?: string;
  excludeId?: string;
  seed?: string;
}): TechTunezVisualStyle {
  const key = options?.key?.trim().toLowerCase() || 'techtunez:default';
  const excluded = options?.excludeId ?? lastUsedByKey.get(key);
  const count = TECHTUNEZ_VISUAL_STYLES.length;
  const prevIdx = excluded ? TECHTUNEZ_VISUAL_STYLES.findIndex((s) => s.id === excluded) : -1;

  let index: number;
  if (options?.seed?.trim()) {
    index = hashSeed(options.seed.trim()) % count;
    if (index === prevIdx) {
      index = (index + 1) % count;
    }
  } else {
    index = (prevIdx + 1) % count;
  }

  const chosen = TECHTUNEZ_VISUAL_STYLES[index];
  lastUsedByKey.set(key, chosen.id);
  return chosen;
}

export function resetVisualStyleHistory(): void {
  lastUsedByKey.clear();
}
