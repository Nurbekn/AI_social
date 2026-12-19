import type { LucideIcon } from "lucide-react";
import type { ModelPreference } from "../../types/model";

export type AgentDepartment = "management" | "intelligence" | "creative" | "growth" | "community";

export interface AgentDefinition {
  id: string;
  name: string;
  department: AgentDepartment;
  description: string;
  icon: LucideIcon;
  color: string;
  responsibilities: string[];
  capabilities: string[];
  restrictions: string[];
}

export type AgentModel = ModelPreference;

export type CustomAgent = Omit<AgentDefinition, "icon" | "color">;

export interface PromptVersion {
  prompt: string;
  savedAt: number;
}

export interface AgentConfiguration {
  prompt: string | null;
  model: AgentModel;
  history: PromptVersion[];
}
