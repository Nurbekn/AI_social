export type Platform = "telegram" | "instagram";
export type OperationMode = "autonomous" | "copilot";
export type ConnectionStatus = "connected" | "disconnected" | "error" | "unknown";

export interface BrandDNA {
  name: string;
  audience: string;
  language: string;
  tone: string;
  keywords: string[];
  rules: string;
  updatedAt: string;
}

export interface PlatformConfiguration {
  platform: Platform;
  accountName: string | null;
  username: string | null;
  connection: ConnectionStatus;
  mode: OperationMode | null;
  brand: BrandDNA | null;
  lastCheckedAt: string | null;
  canPublish: boolean;
  publishingEnabled: boolean;
  linkedDiscussion: string | null;
  channelRole: string | null;
}

export const modeLabels = { autonomous: "Autonomous", copilot: "Copilot" } as const;
export const connectionLabels = {
  connected: "Ulangan",
  disconnected: "Ulanmagan",
  error: "Ulanishda xatolik",
  unknown: "Tekshirilmagan",
} as const;
