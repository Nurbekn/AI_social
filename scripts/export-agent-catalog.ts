import { writeFileSync } from 'node:fs';
import { agentsCatalog } from '../src/features/agents/agentsCatalog';
import { getDefaultPrompt } from '../src/features/agents/agentPrompts';

const catalog = agentsCatalog.map((agent) => ({
  catalogKey: agent.id,
  name: agent.name,
  description: agent.description,
  department: agent.department,
  systemPrompt: getDefaultPrompt(agent),
  model: 'AUTO',
}));

writeFileSync('backend/prisma/agent-catalog.json', `${JSON.stringify(catalog, null, 2)}\n`);
console.log(`Exported ${catalog.length} agents`);
