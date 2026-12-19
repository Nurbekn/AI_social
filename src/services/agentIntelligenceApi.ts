import { apiRequest } from "./apiClient";

export interface AgentRole {
  personality: string;
  remit: string;
  deliverable: string;
}

export interface AgentStudio {
  role: AgentRole & { check: string };
  roleRevision: number;
  proposal: { version: number; prompt: string } | null;
}

export interface AgentMemoryInput {
  agentId: string | null;
  brandId: string | null;
  kind: string;
  content: string;
  provenance: string;
}

export interface AgentMemory extends AgentMemoryInput {
  id: string;
  updatedAt: string;
}

const base = "/api/agent-runtime";
export const agentIntelligenceApi = {
  settings: (id: string) => apiRequest<AgentStudio>(`${base}/studio/${id}`),
  role: (id: string, role: AgentRole, expectedRevision: number) =>
    apiRequest<AgentStudio>(`${base}/studio/${id}/role`, "PATCH", 30000, { ...role, expectedRevision }),
  preview: (id: string, task: string, systemPrompt: string, brandId?: string) =>
    apiRequest<{ status: "MOCKED"; operatingMode: string; tools: Array<{ name: string }>; contextReferences: string[]; messages: Array<{ role: string; content: string }> }>(
      `${base}/studio/${id}/preview`, "POST", 30000, { task, systemPrompt, brandId },
    ),
  brands: () => apiRequest<Array<{ id: string; name: string }>>("/api/editorial/brands"),
  memories: (after?: string) => apiRequest<AgentMemory[]>(`${base}/memory${after ? `?after=${encodeURIComponent(after)}` : ""}`),
  saveMemory: (data: AgentMemoryInput, id?: string) =>
    apiRequest<AgentMemory>(`${base}/memory${id ? `/${id}` : ""}`, id ? "PATCH" : "POST", 30000, data),
  archiveMemory: (id: string) => apiRequest(`${base}/memory/${id}`, "DELETE"),
};
