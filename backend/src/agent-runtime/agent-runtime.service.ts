import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ModelRouterService } from '../model-router/model-router.service';
import type { ProviderName } from '../model-router/provider.types';
import { agentRoute } from '../model-router/agent-route';
import { taskForAgent } from '../model-router/task-models';
import { ToolRegistryService } from '../tool-registry/tool-registry.service';
import { AgentContextService, RUNTIME_POLICY } from './agent-context.service';
import type { WorkflowContext } from './agent-context.service';
import { agentResponseSchema, parseAgentReply } from './agent-result';
import type { RunAgentDto } from './agent-runtime.dto';

@Injectable()
export class AgentRuntimeService {
  private active = 0;
  private exclusive = false;

  constructor(
    private readonly db: DatabaseService,
    private readonly router: ModelRouterService,
    private readonly context: AgentContextService,
    private readonly tools: ToolRegistryService,
  ) {}

  workflowCapacity() {
    return this.exclusive ? 0 : Math.max(0, 2 - this.active);
  }

  async run(dto: RunAgentDto, workflow: WorkflowContext = {}, managed = false) {
    if (managed ? !this.workflowCapacity() : this.active > 0)
      throw new ConflictException('Agent runtime is busy');
    this.active++;
    this.exclusive = !managed;
    try {
      return await this.execute(dto, workflow);
    } finally {
      this.active--;
      this.exclusive = false;
    }
  }

  private async execute(dto: RunAgentDto, workflow: WorkflowContext) {
    const task = dto.task.trim();
    const brandId = dto.brandId ?? null;
    const previousRunIds = dto.previousRunIds ?? [];
    const contextKey =
      brandId ||
      previousRunIds.length ||
      workflow.previousRunIds?.length ||
      workflow.evidence?.length ||
      workflow.structuredResearch
        ? createHash('sha256')
            .update(JSON.stringify([brandId, previousRunIds, workflow]))
            .digest('hex')
        : null;
    const existing = await this.db.agentRun.findUnique({
      where: { requestId: dto.requestId },
    });
    if (existing) {
      if (
        existing.agentId !== dto.agentId ||
        existing.task !== task ||
        (existing.contextKey ?? null) !== contextKey ||
        (existing.requestedPreference ?? undefined) !==
          (dto.preference ?? undefined)
      )
        throw new ConflictException('Request ID already used');
      return existing;
    }

    const agent = await this.db.agent.findUnique({
      where: { id: dto.agentId },
    });
    if (!agent) throw new NotFoundException('Agent not found');
    if (agent.status !== 'ACTIVE')
      throw new ForbiddenException('Agent is inactive');
    if (
      agent.catalogKey === 'atlas' ||
      agent.id === '00000000-0000-4000-8000-000000000001'
    )
      throw new ForbiddenException('Atlas uses its own runtime');

    const context = await this.context.assemble(
      agent,
      task,
      brandId,
      previousRunIds,
      workflow,
    );
    const events: Array<{
      name: string;
      status: string;
      reference?: string;
      output?: string;
    }> = [];
    const audit = () => ({
      policy: RUNTIME_POLICY,
      operatingMode: context.operatingMode,
      policyRevision: context.policyRevision,
      roleRevision: agent.roleRevision,
      contextReferences: [...context.references],
      toolExecutions: events,
    });
    const run = await this.db.agentRun.create({
      data: {
        requestId: dto.requestId,
        agentId: agent.id,
        task,
        brandId,
        contextKey,
        runtimeAudit: audit(),
        promptRevision: agent.promptRevision,
        requestedPreference: dto.preference,
      },
    });
    const route = agentRoute(agent, dto.preference);
    let provider: ProviderName | undefined;
    let model: string | undefined;
    const finish = (
      status: 'FAILED' | 'DEFERRED' | 'BLOCKED' | 'COMPLETED',
      error?: string,
      result?: Extract<
        ReturnType<typeof parseAgentReply>,
        { kind: 'final' }
      >['result'],
    ) =>
      this.db.agentRun.update({
        where: { id: run.id },
        data: {
          status,
          error,
          result: result
            ? {
                ...result,
                execution:
                  status === 'COMPLETED' ? 'TEXT_DELIVERABLE' : 'BLOCKED',
              }
            : undefined,
          provider,
          model,
          output: result?.deliverable || undefined,
          runtimeAudit: audit(),
          completedAt: new Date(),
        },
      });

    if (workflow.requiredReferences?.some((id) => !context.references.has(id)))
      return finish(
        'BLOCKED',
        'Required editorial context exceeds the retrieval budget or is unavailable',
      );

    const configured = Number(process.env.RESEARCH_TOOL_LIMIT ?? 3);
    const researchLimit =
      agent.catalogKey === 'research'
        ? Number.isInteger(configured) && configured >= 0 && configured <= 4
          ? configured
          : 3
        : 0;
    const maxTools = Math.max(2, researchLimit);
    const researchReferences = new Set(
      (workflow.sourceEvidenceIds ?? []).filter((id) =>
        context.references.has(id),
      ),
    );
    let researchCalls = 0;
    let metadataCalls = 0;
    let usedResearchEvidence = false;
    let repaired = false;
    for (let step = 0; step <= maxTools; step++) {
      let response: Awaited<ReturnType<ModelRouterService['generate']>>;
      try {
        response = await this.router.generate({
          preference: provider ?? route.preference,
          modelId: provider ? model : route.modelId,
          activityAgentId: agent.id,
          task: workflow.taskKind ?? (workflow.structuredResearch
            ? 'analysis'
            : taskForAgent(agent.catalogKey)),
          jsonOutput: true,
          responseJsonSchema: agentResponseSchema(
            context.role.check, !!workflow.structuredResearch || usedResearchEvidence,
            workflow.deliverableSchema,
          ),
          maxOutputTokens: 4096,
          messages: context.messages,
        });
      } catch {
        return finish('FAILED', 'Provider execution failed');
      }
      if (response.status !== 'success') {
        return finish(
          response.status === 'deferred' ? 'DEFERRED' : 'FAILED',
          response.reason,
        );
      }
      provider = response.provider;
      model = response.model;
      let reply: ReturnType<typeof parseAgentReply>;
      try {
        reply = parseAgentReply(
          response.text,
          context.role.check,
          context.references,
          workflow.structuredResearch || usedResearchEvidence,
          researchReferences,
          !!workflow.deliverableSchema,
        );
      } catch (error) {
        const issue = error instanceof SyntaxError
          ? 'Response must be valid JSON'
          : error instanceof Error ? error.message : 'Invalid response';
        if (repaired || step === maxTools)
          return finish('FAILED', 'Invalid structured agent response: ' + issue);
        repaired = true;
        context.messages.push({
          role: 'user',
          content: 'Regenerate the response using the immutable JSON contract. ' + issue +
            '. Use the exact required quality check and only supplied reference IDs.',
        });
        continue;
      }
      if (reply.kind === 'final') {
        const blocked =
          !reply.result.deliverable.trim() ||
          reply.result.blockers.length > 0 ||
          reply.result.qualityChecks[context.role.check] !== 'pass';
        return finish(
          blocked ? 'BLOCKED' : 'COMPLETED',
          blocked ? 'Agent result requires review' : undefined,
          reply.result,
        );
      }

      const isResearchTool =
        agent.catalogKey === 'research' && reply.name.startsWith('research.');
      const withinCategoryLimit = isResearchTool
        ? ++researchCalls <= researchLimit
        : ++metadataCalls <= 2;
      if (step === maxTools || !withinCategoryLimit) {
        events.push({ name: reply.name, status: 'LIMIT_REACHED' });
        return finish('BLOCKED', 'Agent tool limit reached');
      }
      const reference = `tool:${step + 1}`;
      let observation: string | undefined;
      let toolStatus: string;
      try {
        const output = await this.tools.executeForAgent(
          agent.id,
          reply.name,
          reply.arguments,
          brandId,
        );
        observation = context.budget.take(
          { kind: 'tool_result', id: reference, output },
          32,
        );
        if (observation) {
          context.references.add(reference);
          if (
            reply.name.startsWith('research.') &&
            output &&
            typeof output === 'object' &&
            'evidenceIds' in output &&
            Array.isArray(output.evidenceIds)
          ) {
            for (const id of output.evidenceIds as unknown[]) {
              if (typeof id !== 'string') continue;
              usedResearchEvidence = true;
              context.references.add(id);
              researchReferences.add(id);
            }
          }
        }
        toolStatus = observation ? 'SUCCEEDED' : 'BUDGET_OMITTED';
      } catch (error) {
        toolStatus =
          error instanceof ForbiddenException
            ? 'DENIED'
            : error instanceof BadRequestException
              ? 'INVALID_ARGUMENTS'
              : 'FAILED';
      }
      events.push({
        name: reply.name,
        status: toolStatus,
        ...(observation ? { reference, output: observation } : {}),
      });
      await this.db.agentRun.update({
        where: { id: run.id },
        data: { runtimeAudit: audit(), provider, model },
      });
      context.messages.push(
        {
          role: 'assistant',
          content: JSON.stringify({ tool: reply.name }),
        },
        {
          role: 'user',
          content:
            observation ??
            JSON.stringify({ kind: 'tool_result', status: toolStatus }),
        },
      );
    }
    return finish('BLOCKED', 'Agent tool limit reached');
  }

  findAll() {
    return this.db.agentRun.findMany({
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async findOne(id: string) {
    const run = await this.db.agentRun.findUnique({ where: { id } });
    if (!run) throw new NotFoundException('Agent run not found');
    return run;
  }
}
