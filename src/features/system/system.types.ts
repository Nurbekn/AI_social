export const engineLabels = {
  atlas: "Atlas Engine",
  automation: "Automation Engine",
  scheduler: "Scheduler",
  agents: "Agent Runtime",
  memory: "Memory Engine",
} as const;

export const providerLabels = {
  gemini: "Google Gemini",
  gpt: "GPT",
  codex: "Codex",
  antigravity: "Antigravity",
  elevenlabs: "ElevenLabs",
} as const;

export type Engine = keyof typeof engineLabels;
export type Provider = keyof typeof providerLabels;
export type HealthStatus = "healthy" | "offline" | "error" | "unknown";
export type AutomationState = "enabled" | "paused" | "unknown";

export interface ProviderStatus {
  health: HealthStatus;
  quota: string | null;
}

export interface SystemStatus {
  automation: AutomationState;
  engines: Record<Engine, HealthStatus>;
  providers: Record<Provider, ProviderStatus>;
  policies: {
    allowPaidUsage: boolean | null;
    requireCodeApproval: boolean | null;
  };
}

export const healthLabels: Record<HealthStatus, string> = {
  healthy: "Faol",
  offline: "Faol emas",
  error: "Xatolik",
  unknown: "Tekshirilmagan",
};

export const automationLabels: Record<AutomationState, string> = {
  enabled: "Yoqilgan",
  paused: "To‘xtatilgan",
  unknown: "Tekshirilmagan",
};
