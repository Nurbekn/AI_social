export const MODEL_PREFERENCES = ["auto", "gpt", "gemini"] as const;

export type ModelPreference = (typeof MODEL_PREFERENCES)[number];

export const MODEL_PREFERENCE_LABELS: Record<ModelPreference, string> = {
  auto: "Auto",
  gpt: "GPT",
  gemini: "Gemini",
};

export const PROVIDER_MODELS = {
  gpt: ["GPT (eng yaxshi mavjud model)", "GPT-4o", "GPT-4o mini", "o3", "o4-mini"],
  gemini: ["Gemini (eng yaxshi mavjud model)", "Gemini 2.5 Pro", "Gemini 2.5 Flash", "Gemini 2.0 Flash"],
} as const;
