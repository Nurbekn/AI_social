import { GOOGLE_MODELS } from '../model-router/task-models';

export const GOOGLE_LIMITS = {
  gemma31:  { rpm: 30, tpm: 16000, rpd: 14400 },
  gemma26:  { rpm: 30, tpm: 16000, rpd: 14400 },
  flash31:  { rpm: 15, tpm: 250000, rpd: 500 },
  flash35:  { rpm: 15, tpm: 250000, rpd: 500 },
  flash36:  { rpm: 5, tpm: 250000, rpd: 20 },
  flash38:  { rpm: 5, tpm: 250000, rpd: 20 },
  hydrogen: { rpm: 5, tpm: 250000, rpd: 20 },
  flash3:   { rpm: 5, tpm: 250000, rpd: 20 },
  flash25:  { rpm: 10, tpm: 250000, rpd: 20 },

  decision2: { rpm: 200, tpm: 50000, rpd: 10000 },
  decision1: { rpm: 200, tpm: 50000, rpd: 10000 },

  embedding2: { rpm: 100, tpm: 30000, rpd: 1000 },
  embedding1: { rpm: 100, tpm: 30000, rpd: 1000 },

  transcribe1: { rpm: 30, tpm: 100000, rpd: 300 },
  transcribe35: { rpm: 3, tpm: 10000, rpd: 25 },

  tts38: { rpm: 3, tpm: 10000, rpd: 10 },
  tts38lite: { rpm: 3, tpm: 10000, rpd: 10 },
  tts31: { rpm: 3, tpm: 10000, rpd: 10 },
  tts25: { rpm: 3, tpm: 10000, rpd: 10 },
} as const;

export type GoogleQuotaKey = keyof typeof GOOGLE_LIMITS;

const normalize = (value: string) =>
  value.toLowerCase().replace(/[^a-z0-9]/g, '');

export function textQuotaKey(model: {
  id: string;
  name: string;
}): GoogleQuotaKey | undefined {
  const slots = (
    Object.keys(GOOGLE_MODELS) as
      Array<keyof typeof GOOGLE_MODELS>
  ).filter(slot => {
    const override =
      process.env[`GEMINI_ROUTE_${slot.toUpperCase()}`];

    return override
      ? model.id === override
      : normalize(model.name) ===
          normalize(GOOGLE_MODELS[slot]) ||
        normalize(model.id.replace(/^models\//, '')) ===
          normalize(GOOGLE_MODELS[slot]);
  });

  return slots.length === 1 ? slots[0] : undefined;
}
