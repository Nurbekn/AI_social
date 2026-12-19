import {
  Injectable,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { AgentsService } from '../agents/agents.service';
import { PermissionsService } from '../permissions/permissions.service';

import {
  ResearchToolsService,
  researchTools,
} from '../research/research-tools.service';
import { ownerActions } from '../atlas-command/owner-intent';

type Agent = Awaited<ReturnType<AgentsService['findOne']>>;

@Injectable()
export class ToolRegistryService {
  constructor(
    private readonly agents: AgentsService,
    private readonly permissions: PermissionsService,
    private readonly research: ResearchToolsService,
  ) {}

  listDefinitions() {
    return [
      {
        name: 'agents.list',
        description: 'List existing agents',
        effect: 'read',
        inputSchema: {
          type: 'object',
          properties: {},
          additionalProperties: false,
        },
      },
      {
        name: 'agents.get',
        description: 'Read agent configuration metadata',
        effect: 'read',
        inputSchema: {
          type: 'object',
          properties: { agentId: { type: 'string' } },
          required: ['agentId'],
          additionalProperties: false,
        },
      },
      {
        name: 'agents.getPrompt',
        description: 'Read an agent current system prompt',
        effect: 'read',
        inputSchema: {
          type: 'object',
          properties: { agentId: { type: 'string' } },
          required: ['agentId'],
          additionalProperties: false,
        },
      },
    ] as const;
  }

  ownerDefinitions() {
    return Object.entries(ownerActions).map(([name, effect]) => ({
      name,
      effect,
    }));
  }

  assertOwnerAction(name: keyof typeof ownerActions) {
    if (!Object.hasOwn(ownerActions, name))
      throw new ForbiddenException('Unknown Atlas owner action');
  }

  agentDefinitions(research = false) {
    const metadata = this.listDefinitions().filter(
      (tool) =>
        tool.name === 'agents.get' &&
        this.permissions.decide(tool.name) === 'allow',
    );
    if (!research) return metadata;
    return [
      ...metadata,
      ...researchTools.map(({ name, description, key }) => ({
        name,
        description,
        effect: name === 'research.retrieve' ? 'public_read' : 'read',
        inputSchema: {
          type: 'object',
          properties: {
            [key]:
              key === 'ids'
                ? { type: 'array', maxItems: 3, items: { type: 'string' } }
                : { type: 'string' },
          },
          required: [key],
          additionalProperties: false,
        },
      })),
    ];
  }

  async executeForAgent(
    agentId: string,
    name: string,
    input: unknown,
    brandId: string | null = null,
  ) {
    if (name.startsWith('research.')) {
      const agent = await this.agents.findOne(agentId);
      if (
        agent.catalogKey !== 'research' ||
        agent.status !== 'ACTIVE' ||
        !researchTools.some((tool) => tool.name === name)
      )
        throw new ForbiddenException('Tool unavailable to this agent runtime');
      return this.research.execute(agentId, brandId, name, input);
    }
    if (name !== 'agents.get' || this.permissions.decide(name) !== 'allow')
      throw new ForbiddenException('Tool unavailable to this agent runtime');
    if (this.getAgentId(input) !== agentId)
      throw new ForbiddenException('Agent metadata is scoped to the caller');
    return this.execute(name, input);
  }

  async execute(name: string, input: unknown) {
    this.permissions.assertAllowed(name);

    switch (name) {
      case 'agents.list': {
        this.validateInput(input, []);
        const agents = await this.agents.findAll();
        return agents.map((agent) => this.summarize(agent));
      }
      case 'agents.get': {
        const id = this.getAgentId(input);
        const agent = await this.agents.findOne(id);
        return this.summarize(agent);
      }
      case 'agents.getPrompt': {
        const id = this.getAgentId(input);
        const agent = await this.agents.findOne(id);
        return {
          agentId: agent.id,
          systemPrompt: agent.systemPrompt,
          revision: agent.promptRevision,
        };
      }
      default:
        throw new BadRequestException('Unknown tool');
    }
  }

  private summarize(agent: Agent) {
    return {
      id: agent.id,
      name: agent.name,
      description: agent.description,
      department: agent.department,
      model: agent.model,
      status: agent.status,
      promptRevision: agent.promptRevision,
    };
  }

  private validateInput(
    input: unknown,
    allowedKeys: string[],
  ): Record<string, unknown> {
    if (typeof input !== 'object' || input === null || Array.isArray(input)) {
      throw new BadRequestException('Invalid tool input');
    }
    const data = input as Record<string, unknown>;
    if (Object.keys(data).some((key) => !allowedKeys.includes(key))) {
      throw new BadRequestException('Unexpected tool argument');
    }
    return data;
  }

  private getAgentId(input: unknown) {
    const data = this.validateInput(input, ['agentId']);
    if (typeof data.agentId !== 'string' || !isUUID(data.agentId)) {
      throw new BadRequestException('Invalid agent ID');
    }
    return data.agentId;
  }
}
