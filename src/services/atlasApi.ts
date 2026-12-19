import type { CreativeState } from './visualBriefApi';
import { apiRequest, ApiError, isDemoMode } from './apiClient';
import { streamDemoAtlasPlan } from './demoMockApi';
import type { ModelPreference } from '../types/model';

export interface AtlasCommand {
  conversationId: string;
  requestId: string;
  message: string;
  model: ModelPreference;
}

export interface AtlasPlan {
  reply: string;
  steps: string[];
  execution?: AtlasExecution | null;
  provider?: string | null;
  model?: string | null;
}

export interface AtlasTurn {
  requestId: string;
  message: string;
  reply: string | null;
  provider: string | null;
  model: string | null;
  execution?: AtlasExecution | null;
  status: 'PENDING' | 'COMPLETED' | 'FAILED' | 'DEFERRED';
  createdAt: string;
}

export const isAtlasConfigured = true;

export type AtlasStreamEvent =
  | { type: 'thinking'; message: string }
  | { type: 'tool_call'; tool: string; label: string; step: number }
  | { type: 'tool_result'; tool: string; ok: boolean; summary: string }
  | { type: 'delta'; text: string }
  | { type: 'done'; result: AtlasPlan }
  | { type: 'error'; message: string };

export async function requestAtlasPlan(command: AtlasCommand): Promise<AtlasPlan> {
  const result = await apiRequest<AtlasPlan>('/api/atlas/plan', 'POST', 90000, command);
  if (typeof result.reply !== 'string' || !Array.isArray(result.steps)) throw new Error('Invalid Atlas response');
  return result;
}

export async function streamAtlasPlan(
  command: AtlasCommand,
  onEvent: (event: AtlasStreamEvent) => void,
  signal?: AbortSignal,
): Promise<AtlasPlan> {
  if (isDemoMode()) return streamDemoAtlasPlan(command, onEvent);
  const timeoutSignal = AbortSignal.timeout(180000);
  const requestSignal = signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal;
  const response = await fetch('/api/atlas/stream', {
    method: 'POST',
    headers: {
      Accept: 'text/event-stream',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(command),
    cache: 'no-store',
    redirect: 'error',
    signal: requestSignal,
  });
  if (!response.ok) {
    let message: string | undefined;
    try {
      const data = (await response.json()) as { message?: unknown };
      if (typeof data.message === 'string') message = data.message;
      else if (Array.isArray(data.message))
        message = data.message.filter((v): v is string => typeof v === 'string').join('; ');
    } catch {
      /* ignore non-JSON error body */
    }
    throw new ApiError(response.status, message);
  }
  if (!response.body) {
    throw new ApiError(502, 'Server oqim javobini yubormadi.');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let finalResult: AtlasPlan | undefined;
  let streamError: string | undefined;

  const processLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed.startsWith('data:')) return;
    const payload = trimmed.slice(5).trim();
    if (!payload) return;
    try {
      const event = JSON.parse(payload) as AtlasStreamEvent;
      onEvent(event);
      if (event.type === 'done') finalResult = event.result;
      if (event.type === 'error') streamError = event.message;
    } catch {
      /* ignore malformed SSE event */
    }
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split('\n');
    buffer = lines.pop() ?? '';
    for (const line of lines) processLine(line);
  }
  if (buffer.trim()) processLine(buffer);

  if (streamError) throw new ApiError(502, streamError);
  if (!finalResult) throw new ApiError(502, 'Atlas javobi yakunlanmadi.');
  return finalResult;
}

export async function getAtlasHistory(conversationId: string): Promise<AtlasTurn[]> {
  try {
    const result = await apiRequest<{ turns: AtlasTurn[] }>(`/api/atlas/conversations/${encodeURIComponent(conversationId)}`);
    if (!Array.isArray(result.turns)) throw new Error('Invalid conversation history');
    return result.turns;
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return [];
    throw error;
  }
}

export interface PromptProposal {
  agentId: string;
  agentName: string;
  expectedRevision: number;
  currentPrompt: string;
  proposedPrompt: string;
  provider: string;
  model: string;
  status: 'PROPOSED';
}

export function proposeAgentPrompt(agentId: string, instruction: string) {
  return apiRequest<PromptProposal>('/api/atlas/prompt-proposals', 'POST', 90000, { agentId, instruction });
}


export interface AtlasApproval {
  id: string;
  status: string;
  action: string;
  reason: string;
  proposedPrompt: string;
  expectedRevision: number;
  payload?: unknown;
}

export interface AtlasExecution {
  type: string;
  data?: unknown;
  workflowId?: string;
  approval?: AtlasApproval;
}

export interface AtlasWorkflow {
  studio?: { id: string; kind: "carousel" | "video"; revision: number } | null;
  id: string;
  startedAt?: string | null;
  objective: string;
  limits: { attempts: number };
  draftStatus?: 'DRAFT_READY' | 'NOT_CREATED' | null;
  draft?: { id: string; revision: number; platform: string; language: string; sourceUrls: string[] } | null;
  blockers?: string[];
  creative?: CreativeState | null;
  opportunities?: { id: string; topic: string; rationale: string; evidenceIds: string[] }[];
  agents: { id: string; name: string }[];
  results: { id: string; output?: string; result?: unknown; status: string; provider?: string | null; model?: string | null }[];
  tasks: {
    id: string;
    key: string;
    status: string;
    agentId: string;
    blockers?: string[];
    recommendedAction?: string | null;
    description: string;
    deliverable: string;
    criteria: string;
    dependencies: string[];
    inputRunIds: string[];
    runId?: string;
    runAt: string;
    attempts: number;
    detail?: string;
    artifact?: {
      files?: string[];
      report?: { source: string; status: string; newItems: number; detail?: string }[];
      evidence?: { id: string; source: string; title: string; url: string }[];
    };
    events: { id: string; status: string; createdAt: string }[];
  }[];
}

export function inspectAtlasWorkflow(id: string, signal?: AbortSignal) {
  return apiRequest<AtlasWorkflow>(`/api/atlas/workflows/${encodeURIComponent(id)}`, 'GET', 15000, undefined, 'json', signal);
}

export function controlAtlasTask(id: string, action: 'pause' | 'cancel' | 'retry') {
  return apiRequest(`/api/atlas/workflow-tasks/${encodeURIComponent(id)}/${action}`, 'POST');
}


export function startAtlasWorkflow(id: string) {
  return apiRequest<AtlasWorkflow>(`/api/atlas/workflows/${encodeURIComponent(id)}/start`, 'POST');
}
