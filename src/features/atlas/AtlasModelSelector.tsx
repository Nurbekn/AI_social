import { ChevronDown, Sparkles } from "lucide-react";
import { MODEL_PREFERENCES } from "../../types/model";
import type { ModelPreference } from "./atlas.types";

const LABELS: Record<ModelPreference, string> = {
  auto: "Auto (Gemini → GPT)",
  gemini: "Gemini",
  gpt: "GPT",
};

interface AtlasModelSelectorProps {
  value: ModelPreference;
  disabled?: boolean;
  onChange: (model: ModelPreference) => void;
}

export function AtlasModelSelector({
  value,
  disabled = false,
  onChange,
}: AtlasModelSelectorProps) {
  return (
    <label className="atlas-model-pill" title="AI modelini tanlash">
      <Sparkles size={14} className="atlas-model-pill-icon" aria-hidden="true" />
      <select
        value={value}
        disabled={disabled}
        aria-label="Model tanlash"
        onChange={(event) => onChange(event.target.value as ModelPreference)}
      >
        {MODEL_PREFERENCES.map((model) => (
          <option key={model} value={model}>
            {LABELS[model]}
          </option>
        ))}
      </select>
      <ChevronDown size={14} className="atlas-model-pill-chevron" aria-hidden="true" />
    </label>
  );
}
