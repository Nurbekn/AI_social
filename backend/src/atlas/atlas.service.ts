import { agentRoute } from '../model-router/agent-route';
import {
  ConflictException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ModelRouterService } from '../model-router/model-router.service';
import type { ModelMessage } from '../model-router/provider.types';
import type { AtlasCommandDto, PromptProposalDto } from './atlas.dto';
import {
  ATLAS_SYSTEM_PROMPT,
  buildAtlasAgentSystemPrompt,
} from './atlas.prompt';
import { ContextService } from '../context/context.service';
import { buildBrandStrategy } from '../context/brand-strategy';
import { isUUID } from 'class-validator';
import { ATLAS_ID } from './atlas.identity';
import { parseOwnerIntent } from '../atlas-command/owner-intent';
import { AtlasCommandService } from '../atlas-command/atlas-command.service';
import type { Prisma } from '../generated/prisma/client';
import {
  AtlasToolsService,
  formatAtlasToolsForPrompt,
  getAtlasToolLabel,
  serializeAtlasModelData,
} from './atlas-tools';

const MAX_TOOL_STEPS = 3;
const MAX_TOOLS_PER_STEP = 4;
const CONVERSATION_LOCK_TIMEOUT_MS = 3 * 60_000;
const HISTORY_TURN_LIMIT = 16;
const TOOL_CALL_LEAK_PATTERN = /"type"\s*:\s*"tool_call"/i;
const CLEAN_FALLBACK_REPLY =
  'Kechirasiz, javobni shakllantirishda texnik xatolik yuz berdi. Iltimos, savolingizni qayta yuboring.';

export interface AtlasPlanResult {
  reply: string;
  steps: string[];
  execution?: unknown;
  provider?: string | null;
  model?: string | null;
}

export type AtlasStreamEvent =
  | { type: 'thinking'; message: string }
  | { type: 'tool_call'; tool: string; label: string; step: number }
  | { type: 'tool_result'; tool: string; ok: boolean; summary: string }
  | { type: 'delta'; text: string }
  | { type: 'done'; result: AtlasPlanResult }
  | { type: 'error'; message: string };

interface ParsedToolCall {
  tool: string;
  args: Record<string, unknown>;
  status?: string;
}

type ParsedAgentTurn =
  | { type: 'tool_calls'; calls: ParsedToolCall[] }
  | { type: 'reply'; reply: string }
  | { type: 'malformed_tool_call'; raw: string };

function toToolCall(value: unknown): ParsedToolCall | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const obj = value as Record<string, unknown>;
  if (obj.type !== 'tool_call' || typeof obj.tool !== 'string' || !obj.tool.trim()) {
    return null;
  }
  const args =
    obj.args && typeof obj.args === 'object' && !Array.isArray(obj.args)
      ? (obj.args as Record<string, unknown>)
      : {};
  const status =
    typeof obj.status === 'string' && obj.status.trim()
      ? obj.status.trim().slice(0, 120)
      : undefined;
  return { tool: obj.tool.trim(), args, status };
}

function tryParseJson(candidate: string): unknown {
  try {
    return JSON.parse(candidate);
  } catch {
    // Also handle adjacent JSON objects separated by whitespace (e.g. NDJSON).
    if (/^\s*\{[\s\S]*\}\s*$/.test(candidate) && /\}\s*\{/.test(candidate)) {
      try {
        return JSON.parse(`[${candidate.replace(/\}\s*\{/g, '},{')}]`);
      } catch {
        return undefined;
      }
    }
    return undefined;
  }
}

function extractJsonCandidates(raw: string): string[] {
  const candidates: string[] = [];
  const trimmed = raw.trim();
  if (!trimmed) return candidates;
  candidates.push(trimmed);

  const fenceMatch = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  if (fenceMatch?.[1]) {
    candidates.push(fenceMatch[1].trim());
  }

  const stripped = trimmed.replace(/^```(?:json)?\s*|\s*```$/g, '').trim();
  if (stripped && !candidates.includes(stripped)) {
    candidates.push(stripped);
  }

  const firstArr = stripped.indexOf('[');
  const lastArr = stripped.lastIndexOf(']');
  const firstObj = stripped.indexOf('{');
  const lastObj = stripped.lastIndexOf('}');

  const spans: Array<[number, number]> = [];
  if (firstArr !== -1 && lastArr > firstArr) spans.push([firstArr, lastArr]);
  if (firstObj !== -1 && lastObj > firstObj) spans.push([firstObj, lastObj]);
  spans.sort((a, b) => a[0] - b[0]);
  for (const [start, end] of spans) {
    const slice = stripped.slice(start, end + 1).trim();
    if (slice && !candidates.includes(slice)) candidates.push(slice);
  }
  return candidates;
}

function looksLikeToolCallJson(text: string): boolean {
  return TOOL_CALL_LEAK_PATTERN.test(text);
}

function parseAgentTurn(raw: string): ParsedAgentTurn {
  const trimmed = raw.trim();
  for (const candidate of extractJsonCandidates(trimmed)) {
    const parsed = tryParseJson(candidate);
    if (parsed === undefined) continue;
    if (Array.isArray(parsed)) {
      const calls = parsed
        .map(toToolCall)
        .filter((item): item is ParsedToolCall => item !== null)
        .slice(0, MAX_TOOLS_PER_STEP);
      if (calls.length > 0) return { type: 'tool_calls', calls };
      if (looksLikeToolCallJson(candidate)) {
        return { type: 'malformed_tool_call', raw: trimmed };
      }
      continue;
    }
    const single = toToolCall(parsed);
    if (single) return { type: 'tool_calls', calls: [single] };
    if (
      parsed &&
      typeof parsed === 'object' &&
      (parsed as Record<string, unknown>).type === 'reply' &&
      typeof (parsed as Record<string, unknown>).reply === 'string'
    ) {
      return {
        type: 'reply',
        reply: ((parsed as Record<string, unknown>).reply as string).trim(),
      };
    }
  }
  if (looksLikeToolCallJson(trimmed)) {
    return { type: 'malformed_tool_call', raw: trimmed };
  }
  return { type: 'reply', reply: trimmed };
}

@Injectable()
export class AtlasService implements OnModuleDestroy {
  private readonly logger = new Logger(AtlasService.name);
  private readonly locks = new Map<string, ReturnType<typeof setTimeout>>();

  constructor(
    private readonly db: DatabaseService,
    private readonly router: ModelRouterService,
    private readonly context: ContextService,
    private readonly actions: AtlasCommandService,
    private readonly tools: AtlasToolsService,
  ) {}

  onModuleDestroy() {
    for (const timer of this.locks.values()) clearTimeout(timer);
    this.locks.clear();
  }

  private acquireLock(conversationId: string) {
    if (this.locks.has(conversationId)) {
      throw new ConflictException('Atlas is already processing a message in this conversation');
    }
    const timer = setTimeout(() => {
      this.logger.warn(`Force-releasing stale Atlas lock for conversation ${conversationId}`);
      this.locks.delete(conversationId);
    }, CONVERSATION_LOCK_TIMEOUT_MS);
    timer.unref();
    this.locks.set(conversationId, timer);
  }

  private releaseLock(conversationId: string) {
    const timer = this.locks.get(conversationId);
    if (timer) {
      clearTimeout(timer);
      this.locks.delete(conversationId);
    }
  }

  private async resolvePublishReference(message: string, conversationId: string, requestId: string) {
    const intent = parseOwnerIntent(message);
    if (intent.action !== 'publishTelegramDraft' || intent.target) return message;
    const previous = await this.db.atlasTurn.findFirst({
      where: { conversationId, requestId: { not: requestId } },
      orderBy: [{ createdAt: 'desc' }, { requestId: 'desc' }],
      select: { status: true, execution: true, message: true },
    });
    if (previous?.status !== 'COMPLETED') return message;
    const execution = previous.execution as { type?: string; workflowId?: string; data?: { id?: string; revision?: number; draft?: { id?: string; revision?: number } } } | null;
    let draftId: string | undefined;
    let revision: number | undefined;
    if (execution?.type === 'RESULT') {
      const previousIntent = parseOwnerIntent(previous.message);
      if (previousIntent.action === 'draft' || previousIntent.action === 'editDraft') {
        draftId = execution.data?.id;
        revision = execution.data?.revision;
      }
      if (previousIntent.action === 'renderDraft') {
        draftId = execution.data?.draft?.id;
        revision = execution.data?.draft?.revision;
      }
    }
    if (execution?.type === 'WORKFLOW' && execution.workflowId && isUUID(execution.workflowId)) {
      const tasks = await this.db.workflowTask.findMany({
        where: { workflowId: execution.workflowId, status: 'COMPLETED', key: 'editorial-copy' },
        select: { id: true },
      });
      const drafts = tasks.length ? await this.db.contentDraft.findMany({
        where: { productionTaskId: { in: tasks.map(task => task.id) }, platform: 'telegram' },
        select: { id: true, revision: true }, take: 2,
      }) : [];
      if (drafts.length === 1) {
        draftId = drafts[0].id;
        revision = drafts[0].revision;
      }
    }
    if (draftId && isUUID(draftId) && revision && Number.isSafeInteger(revision))
      return `telegramga joyla ${draftId} v${revision}`;
    return message;
  }

  private async resolveDraftReference(
    message: string,
    conversationId: string,
    requestId: string,
  ) {
    const normalized = message
      .trim()
      .toLowerCase()
      .replace(/[.!?]+$/, '');
    const uz = /^(?:endi )?shunga rasm tayyorla$/.test(normalized);
    if (
      !uz &&
      !/^(?:now )?(?:prepare|render) an image for (?:it|this)$/.test(normalized)
    )
      return message;
    const previous = await this.db.atlasTurn.findFirst({
      where: { conversationId, requestId: { not: requestId } },
      orderBy: [{ createdAt: 'desc' }, { requestId: 'desc' }],
      select: { status: true, execution: true, message: true },
    });
    if (previous?.status === 'COMPLETED') {
      const execution = previous.execution as {
        type?: string;
        workflowId?: string;
        data?: { id?: string; status?: string; draft?: { id?: string } };
      } | null;
      let id =
        execution?.type === 'RESULT' && execution.data?.status === 'DRAFT_READY'
          ? execution.data.draft?.id
          : undefined;
      const previousIntent = parseOwnerIntent(previous.message);
      if (
        execution?.type === 'RESULT' &&
        (previousIntent.action === 'draft' ||
          previousIntent.action === 'editDraft') &&
        execution.data?.id === previousIntent.target
      )
        id = execution.data?.id;
      if (
        execution?.type === 'WORKFLOW' &&
        execution.workflowId &&
        isUUID(execution.workflowId)
      ) {
        const tasks = await this.db.workflowTask.findMany({
          where: {
            workflowId: execution.workflowId,
            status: 'COMPLETED',
            key: 'editorial-copy',
          },
          select: { id: true },
        });
        const drafts = tasks.length
          ? await this.db.contentDraft.findMany({
              where: { productionTaskId: { in: tasks.map((task) => task.id) } },
              select: { id: true },
              take: 2,
            })
          : [];
        if (drafts.length === 1) id = drafts[0].id;
      }
      if (
        id &&
        isUUID(id) &&
        (await this.db.contentDraft.count({ where: { id } }))
      )
        return uz
          ? 'post uchun rasm tayyorla ' + id
          : 'render local graphic for draft ' + id;
    }
    return uz ? 'post uchun rasm tayyorla' : 'prepare a visual brief';
  }

  plan(dto: AtlasCommandDto): Promise<AtlasPlanResult> {
    return this.runTurn(dto);
  }

  async stream(
    dto: AtlasCommandDto,
    onEvent: (event: AtlasStreamEvent) => void,
  ): Promise<void> {
    try {
      await this.runTurn(dto, onEvent);
    } catch (error) {
      const message =
        error instanceof Error && error.message
          ? error.message
          : 'Atlas so‘rovini bajarib bo‘lmadi.';
      onEvent({ type: 'error', message });
    }
  }

  private async runTurn(
    dto: AtlasCommandDto,
    onEvent?: (event: AtlasStreamEvent) => void,
  ): Promise<AtlasPlanResult> {
    this.acquireLock(dto.conversationId);
    try {
      const message = dto.message.trim();
      const existing = await this.db.atlasTurn.findUnique({
        where: { requestId: dto.requestId },
      });
      if (existing) {
        if (
          existing.conversationId !== dto.conversationId ||
          existing.message !== message ||
          existing.modelPreference !== dto.model
        )
          throw new ConflictException('Request ID already used');
        if (
          (existing.status === 'COMPLETED' || existing.status === 'DEFERRED') &&
          existing.reply
        ) {
          const cached: AtlasPlanResult = {
            reply: existing.reply,
            steps: [],
            execution: existing.execution,
            provider: existing.provider,
            model: existing.model,
          };
          onEvent?.({ type: 'delta', text: cached.reply });
          onEvent?.({ type: 'done', result: cached });
          return cached;
        }
        throw new ConflictException(
          `Request already recorded: ${existing.status}`,
        );
      }

      await this.db.$transaction(async (tx) => {
        await tx.agent.upsert({
          where: { id: ATLAS_ID },
          update: {},
          create: {
            id: ATLAS_ID,
            catalogKey: 'atlas',
            name: 'Atlas',
            description: 'AI OS Director',
            department: 'management',
            systemPrompt: ATLAS_SYSTEM_PROMPT,
            model: 'AUTO',
          },
        });
        const conversation = await tx.conversation.upsert({
          where: { id: dto.conversationId },
          update: {},
          create: {
            id: dto.conversationId,
            agentId: ATLAS_ID,
            title: message.slice(0, 80),
          },
        });
        if (conversation.agentId !== ATLAS_ID)
          throw new ConflictException('Invalid Atlas conversation');
        await tx.atlasTurn.create({
          data: {
            requestId: dto.requestId,
            conversationId: dto.conversationId,
            message,
            modelPreference: dto.model,
          },
        });
      });

      onEvent?.({ type: 'thinking', message: 'Atlas o‘ylamoqda...' });

      // Deterministic exact owner commands (works even offline / 0 LLM calls, preserves Emergency Stop & tests).
      try {
        const resolved = await this.resolveDraftReference(
          await this.resolvePublishReference(message, dto.conversationId, dto.requestId),
          dto.conversationId,
          dto.requestId,
        );
        const action = await this.actions.executeOwner(
          resolved,
          dto.requestId,
          dto.model,
        );
        if (action) {
          const execution = JSON.parse(
            JSON.stringify(action),
          ) as Prisma.InputJsonObject;
          await this.db.atlasTurn.update({
            where: { requestId: dto.requestId },
            data: {
              status: action.type === 'DEFERRED' ? 'DEFERRED' : 'COMPLETED',
              reply: action.reply,
              execution,
            },
          });
          const res: AtlasPlanResult = { reply: action.reply, steps: [], execution };
          onEvent?.({ type: 'delta', text: res.reply });
          onEvent?.({ type: 'done', result: res });
          return res;
        }
      } catch (error) {
        if (error instanceof HttpException && error.getStatus() < 500) {
          await this.db.atlasTurn.update({
            where: { requestId: dto.requestId },
            data: {
              status: 'FAILED',
              reply: error.message,
              execution: { type: 'REJECTED' },
            },
          });
        } else {
          await this.markFailed(dto.requestId);
        }
        throw error;
      }

      // Unified single-pass agent loop (up to MAX_TOOL_STEPS tool calls + final grounded reply).
      const agent = await this.db.agent.findUniqueOrThrow({
        where: { id: ATLAS_ID },
      });
      const route = agentRoute(agent, dto.model === 'auto' ? undefined : dto.model);
      const messages = await this.buildContext(
        dto.conversationId,
        message,
        agent.systemPrompt,
      );

      let lastProvider: string | null = null;
      let lastModel: string | null = null;
      let lastExecution: Prisma.InputJsonObject | undefined;
      const steps: string[] = [];
      let finalReply: string | undefined;

      for (let step = 0; step <= MAX_TOOL_STEPS; step++) {
        const allowTools = step < MAX_TOOL_STEPS;
        if (!allowTools) {
          messages.push({
            role: 'user',
            content:
              'Tool call limit reached for this turn. Return your final concise reply now as {"type":"reply","reply":"..."} grounded strictly in the tool outputs above.',
          });
        }

        let result: Awaited<ReturnType<ModelRouterService['generate']>>;
        try {
          result = await this.router.generate({
            messages,
            ...route,
            task: 'chat',
            jsonOutput: true,
            maxOutputTokens: 1500,
          });
        } catch (error) {
          this.logger.error(
            `Atlas model call failed at step ${step}: ${error instanceof Error ? error.message : String(error)}`,
          );
          await this.markFailed(dto.requestId);
          throw new ServiceUnavailableException('AI provider failed');
        }

        if (result.status !== 'success') {
          await this.db.atlasTurn.update({
            where: { requestId: dto.requestId },
            data: {
              status: result.status === 'deferred' ? 'DEFERRED' : 'FAILED',
            },
          });
          throw new ServiceUnavailableException(
            result.status === 'deferred'
              ? 'No eligible AI provider available'
              : 'AI request failed',
          );
        }

        lastProvider = result.provider;
        lastModel = result.model;
        const parsed = parseAgentTurn(result.text);

        if (parsed.type === 'tool_calls' && allowTools) {
          const results: Array<{
            tool: string;
            ok: boolean;
            summary: string;
            data: unknown;
          }> = [];
          for (const [idx, call] of parsed.calls.entries()) {
            const label = call.status ?? getAtlasToolLabel(call.tool);
            steps.push(call.tool);
            onEvent?.({
              type: 'tool_call',
              tool: call.tool,
              label,
              step: step + 1,
            });

            const callRequestId =
              parsed.calls.length === 1
                ? `${dto.requestId}:t${step + 1}`
                : `${dto.requestId}:t${step + 1}:${idx + 1}`;
            const outcome = await this.tools.execute(
              call.tool,
              call.args,
              callRequestId,
              dto.model,
            );
            if (outcome.execution) {
              lastExecution = outcome.execution as Prisma.InputJsonObject;
            }
            onEvent?.({
              type: 'tool_result',
              tool: call.tool,
              ok: outcome.ok,
              summary: outcome.summary.slice(0, 200),
            });
            results.push({
              tool: call.tool,
              ok: outcome.ok,
              summary: outcome.summary,
              data: outcome.data ?? null,
            });
          }

          const assistantPayload =
            parsed.calls.length === 1
              ? { type: 'tool_call', tool: parsed.calls[0].tool, args: parsed.calls[0].args }
              : parsed.calls.map((c) => ({ type: 'tool_call', tool: c.tool, args: c.args }));
          const maxLen = parsed.calls.length === 1 ? 6000 : 10000;
          const userPayload = results.length === 1
            ? `tool_result: ${serializeAtlasModelData(results[0]).slice(0, maxLen)}`
            : `tool_results: ${serializeAtlasModelData(results).slice(0, maxLen)}`;

          messages.push(
            { role: 'assistant', content: JSON.stringify(assistantPayload) },
            { role: 'user', content: userPayload },
          );
          continue;
        }

        if (parsed.type === 'malformed_tool_call' || parsed.type === 'tool_calls') {
          this.logger.warn(
            `Atlas received unexecutable/malformed tool_call output at step ${step}; running plain-text recovery pass`,
          );
          finalReply = await this.recoverPlainReply(messages, route);
          break;
        }

        finalReply = parsed.reply;
        break;
      }

      if (finalReply && looksLikeToolCallJson(finalReply)) {
        this.logger.warn('Atlas safety net caught leaked tool_call JSON in final reply');
        finalReply = await this.recoverPlainReply(messages, route);
      }

      const replyText =
        finalReply && finalReply.length > 0 && !looksLikeToolCallJson(finalReply)
          ? finalReply
          : CLEAN_FALLBACK_REPLY;

      await this.db.$transaction(async (tx) => {
        await tx.atlasTurn.update({
          where: { requestId: dto.requestId },
          data: {
            reply: replyText,
            execution: lastExecution,
            provider: lastProvider,
            model: lastModel,
            status: 'COMPLETED',
          },
        });
        await tx.conversation.update({
          where: { id: dto.conversationId },
          data: { updatedAt: new Date() },
        });
      });

      const response: AtlasPlanResult = {
        reply: replyText,
        steps,
        execution: lastExecution,
        provider: lastProvider,
        model: lastModel,
      };
      onEvent?.({ type: 'delta', text: replyText });
      onEvent?.({ type: 'done', result: response });
      return response;
    } finally {
      this.releaseLock(dto.conversationId);
    }
  }

  private async buildContext(
    conversationId: string,
    message: string,
    systemPrompt: string,
  ): Promise<ModelMessage[]> {
    const history = await this.db.atlasTurn.findMany({
      where: { conversationId, status: 'COMPLETED' },
      orderBy: [{ createdAt: 'desc' }, { requestId: 'desc' }],
      take: HISTORY_TURN_LIMIT,
    });
    const messages: ModelMessage[] = [
      {
        role: 'system',
        content: buildAtlasAgentSystemPrompt(
          new Date(),
          systemPrompt,
          formatAtlasToolsForPrompt(),
        ),
      },
    ];
    for (const turn of history.reverse()) {
      if (!turn.reply) continue;
      messages.push(
        { role: 'user', content: turn.message.slice(0, 1500) },
        { role: 'assistant', content: turn.reply.slice(0, 2000) },
      );
    }
    const policy = await this.db.automationPolicy.findUnique({
      where: { id: 'owner' },
      select: { setupCompleted: true, setupBrandId: true },
    });
    if (policy?.setupCompleted && policy.setupBrandId) {
      const brand = await this.db.brandProfile.findUnique({
        where: { id: policy.setupBrandId },
      });
      if (brand) {
        messages.splice(1, 0, {
          role: 'system',
          content: buildBrandStrategy(brand),
        });
      }
    }
    const systemContext = await this.context.build(message);
    if (systemContext) {
      messages.push({
        role: 'user',
        content: serializeAtlasModelData({
          type: 'retrieved_application_data',
          data: JSON.parse(systemContext) as Record<string, unknown>,
        }).slice(0, 6000),
      });
    }
    messages.push({ role: 'user', content: message });
    return messages;
  }

  proposePrompt(dto: PromptProposalDto) {
    return this.actions.proposePrompt(dto);
  }

  async getHistory(conversationId: string) {
    const conversation = await this.db.conversation.findFirst({
      where: { id: conversationId, agentId: ATLAS_ID },
    });
    if (!conversation) throw new NotFoundException('Conversation not found');
    const turns = await this.db.atlasTurn.findMany({
      where: { conversationId },
      orderBy: [{ createdAt: 'desc' }, { requestId: 'desc' }],
      take: 50,
    });
    return { conversation, turns: turns.reverse() };
  }

  private async recoverPlainReply(
    messages: ModelMessage[],
    route: ReturnType<typeof agentRoute>,
  ): Promise<string> {
    try {
      const recovery = await this.router.generate({
        messages: [
          ...messages,
          {
            role: 'user',
            content:
              'JSON yoki tool_call yozmasdan, faqat foydalanuvchiga tushunarli oddiy o‘zbek tilida (Markdown) qisqa va aniq yakuniy javob bering.',
          },
        ],
        ...route,
        task: 'chat',
        jsonOutput: false,
        maxOutputTokens: 1000,
      });
      if (recovery.status === 'success') {
        const text = recovery.text.trim();
        if (text && !looksLikeToolCallJson(text)) {
          const unwrapped = parseAgentTurn(text);
          if (unwrapped.type === 'reply' && unwrapped.reply && !looksLikeToolCallJson(unwrapped.reply)) {
            return unwrapped.reply;
          }
          return text;
        }
      }
    } catch (error) {
      this.logger.warn(
        `Atlas recovery pass failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    return CLEAN_FALLBACK_REPLY;
  }

  private async markFailed(requestId: string) {
    await this.db.atlasTurn.update({
      where: { requestId },
      data: { status: 'FAILED' },
    });
  }
}
