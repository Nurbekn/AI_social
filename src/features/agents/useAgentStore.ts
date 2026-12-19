import { useEffect, useState } from "react";
import { agentApi } from "../../services/agentApi";
import type { BackendAgent } from "../../services/agentApi";
import { useOwnerSession } from "../../services/apiClient";
import { agentsCatalog } from "./agentsCatalog";
import { atlasDefinition, getDefaultPrompt, toAgentDefinition } from "./agentPrompts";
import type { AgentConfiguration, CustomAgent } from "./agents.types";

export function useAgentStore() {
  const authorized = useOwnerSession();
  const [result, setResult] = useState<{ agents: BackendAgent[]; error?: string }>();
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!authorized) return;
    let active = true;
    agentApi.list()
      .then((agents) => { if (active) setResult({ agents }); })
      .catch(() => { if (active) setResult({ agents: [], error: "Agentlarni yuklab bo‘lmadi." }); });
    return () => { active = false; };
  }, [authorized, revision]);

  return {
    agents: authorized ? result?.agents ?? [] : [],
    loading: authorized && !result,
    error: authorized ? result?.error : "Backend sessiyasini oching.",
    refresh: () => setRevision((value) => value + 1),
  };
}

export function legacyImportAvailable() {
  return localStorage.getItem("ai-os-agent-config") !== null;
}

export async function importLegacyAgents() {
  const raw = localStorage.getItem("ai-os-agent-config");
  if (!raw) return;
  const { state, version } = JSON.parse(raw) as {
    state: { customAgents: CustomAgent[]; configurations: Record<string, AgentConfiguration> };
    version: number;
  };
  if (version !== 1) throw new Error("Unsupported agent backup version");
  const definitions = [...agentsCatalog, atlasDefinition, ...state.customAgents.map(toAgentDefinition)];
  const keys = new Set([...state.customAgents.map(({ id }) => id), ...Object.keys(state.configurations)]);
  // Validate all keys before importing any records.
  const inputs = [...keys].map((legacyKey) => {
    const agent = definitions.find(({ id }) => id === legacyKey);
    if (!agent) throw new Error(`Unknown legacy agent: ${legacyKey}`);
    const configuration = state.configurations[legacyKey];
    return {
      legacyKey,
      name: agent.name,
      description: agent.description,
      department: agent.department,
      responsibilities: agent.responsibilities,
      systemPrompt: configuration?.prompt ?? getDefaultPrompt(agent),
      model: (configuration?.model ?? "auto").toUpperCase() as BackendAgent["model"],
      history: (configuration?.history ?? []).map(({ prompt, savedAt }) => ({
        prompt, savedAt: new Date(savedAt).toISOString(),
      })),
    };
  });
  for (const input of inputs) await agentApi.importLegacy(input);
  // Keep the original backup available if the browser data changes during import.
  if (localStorage.getItem("ai-os-agent-config") === raw) {
    localStorage.setItem("ai-os-agent-config-imported", raw);
    localStorage.removeItem("ai-os-agent-config");
  }
}
