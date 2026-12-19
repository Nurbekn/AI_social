import { Test } from '@nestjs/testing';
import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { ToolRegistryService } from './tool-registry.service';
import { AgentsService } from '../agents/agents.service';
import { ResearchToolsService } from '../research/research-tools.service';
import { PermissionsService } from '../permissions/permissions.service';

jest.mock('../research/research-tools.service', () => ({
  ResearchToolsService: class ResearchToolsService {},
  researchTools: [],
}));

jest.mock('../agents/agents.service', () => ({
  AgentsService: class AgentsService {},
}));

describe('ToolRegistryService', () => {
  let service: ToolRegistryService;
  const agent = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    name: 'Copywriter',
    description: 'Creates posts',
    department: 'creative',
    model: 'AUTO',
    status: 'ACTIVE',
    systemPrompt: 'Write technology posts',
    promptRevision: 1,
  };

  beforeEach(async () => {
    const module = await Test.createTestingModule({
      providers: [
        ToolRegistryService,
        PermissionsService,
        { provide: ResearchToolsService, useValue: {} },
        {
          provide: AgentsService,
          useValue: {
            findAll: () => Promise.resolve([agent]),
            findOne: () => Promise.resolve(agent),
          },
        },
      ],
    }).compile();
    service = module.get(ToolRegistryService);
  });

  it('lists agents without exposing prompts', async () => {
    const result = await service.execute('agents.list', {});
    expect(result).toEqual([expect.objectContaining({ name: 'Copywriter' })]);
    expect(JSON.stringify(result)).not.toContain(agent.systemPrompt);
  });

  it('reads metadata without exposing prompts', async () => {
    const result = await service.execute('agents.get', { agentId: agent.id });
    expect(result).toEqual(expect.objectContaining({ id: agent.id }));
    expect(JSON.stringify(result)).not.toContain(agent.systemPrompt);
  });

  it('reads a prompt only through the dedicated tool', async () => {
    await expect(
      service.execute('agents.getPrompt', { agentId: agent.id }),
    ).resolves.toEqual({
      agentId: agent.id,
      systemPrompt: agent.systemPrompt,
      revision: 1,
    });
  });

  it('rejects unknown and unregistered write tools', async () => {
    await expect(
      service.execute('system.executeCommand', {}),
    ).rejects.toBeInstanceOf(ForbiddenException);
    await expect(
      service.execute('agents.updatePrompt', {}),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('rejects invalid arguments', async () => {
    await expect(
      service.execute('agents.get', { agentId: 'invalid-id' }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.execute('agents.list', { unexpected: true }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });
});
