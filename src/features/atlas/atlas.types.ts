import type { ModelPreference } from "../../types/model";

export type { ModelPreference };

export interface AtlasConversation {
  id: string;
  draft: string;
  title?: string;
  model: ModelPreference;
  modelVariant?: string;
  updatedAt: number;
}
