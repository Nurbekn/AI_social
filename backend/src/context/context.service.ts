import { Injectable } from '@nestjs/common';
import { ToolRegistryService } from '../tool-registry/tool-registry.service';

interface AgentSummary {
  id: string;
  name: string;
  description: string;
  department: string;
  model: string;
  status: string;
  promptRevision: number;
}

@Injectable()
export class ContextService {
  constructor(private readonly tools: ToolRegistryService) {}

  async build(message: string): Promise<string | null> {
    const normalized = message.toLowerCase();
    const result: unknown = await this.tools.execute('agents.list', {});
    if (!Array.isArray(result)) return null;

    const agents = result as AgentSummary[];
    const matched = agents.filter((agent) =>
      normalized.includes(agent.name.toLowerCase()),
    );
    const agentRelated =
      matched.length > 0 ||
      /agent|xodim|copywriter|researcher|designer|prompt/i.test(normalized);
    if (!agentRelated) return null;

    const relevantAgents = matched.length > 0 ? matched : agents.slice(0, 20);
    const context: Record<string, unknown> = {
      source: 'AI OS local database',
      totalAgents: agents.length,
      agents: relevantAgents,
      omittedAgents: agents.length - relevantAgents.length,
    };

    if (/prompt/i.test(normalized) && matched.length === 1) {
      context.agentPrompt = await this.tools.execute('agents.getPrompt', {
        agentId: matched[0].id,
      });
    }
    return JSON.stringify(context);
  }
}
