import type { BackendAgent } from "../../services/agentApi";
import { agentsCatalog, departments } from "./agentsCatalog";
import { atlasDefinition, toAgentDefinition } from "./agentPrompts";
import { useAgentStore } from "./useAgentStore";
import type { AgentDepartment } from "./agents.types";

export function backendAgentDefinition(agent: BackendAgent) {
  const catalog = agent.catalogKey === "atlas" ? atlasDefinition :
    agentsCatalog.find(({ id }) => id === agent.catalogKey);
  const department = Object.hasOwn(departments, agent.department)
    ? agent.department as AgentDepartment : "creative";
  return {
    ...toAgentDefinition({
      id: agent.id,
      name: agent.name,
      description: agent.description,
      department,
      responsibilities: agent.responsibilities,
      capabilities: [],
      restrictions: ["Faqat berilgan ruxsatlar doirasida ishlash"],
    }),
    ...catalog,
    id: agent.catalogKey ?? agent.legacyKey ?? agent.id,
    name: agent.name,
    description: agent.description,
    department,
  };
}

export function useAgentDefinition(agentId?: string) {
  const store = useAgentStore();
  const record = store.agents.find((item) =>
    item.id === agentId || item.catalogKey === agentId || item.legacyKey === agentId);
  return { ...store, record, agent: record ? backendAgentDefinition(record) : undefined };
}
