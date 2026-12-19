import { apiFeedback, taskStatus } from '../../components/common/taskFeedback';
import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  ArrowUp,
  CalendarCheck,
  Check,
  CheckCircle2,
  ChevronDown,
  Copy,
  FolderKanban,
  LoaderCircle,
  MessageSquare,
  Orbit,
  PenLine,
  RotateCw,
  Sparkles,
  Square,
  XCircle,
} from 'lucide-react';
import { describeExecution, type ActiveCanvasItem } from './executionMeta';
import { SafeMarkdown } from './SafeMarkdown';
import { getAtlasHistory, streamAtlasPlan } from '../../services/atlasApi';
import type { AtlasExecution, AtlasTurn } from '../../services/atlasApi';
import { useOwnerSession } from '../../services/apiClient';
import { useAtlasDraftStore } from './useAtlasDraftStore';
import type { AtlasConversation } from './atlas.types';

interface Props {
  conversation: AtlasConversation;
  activeCanvasTurnId: string | null;
  onOpenCanvas: (item: ActiveCanvasItem) => void;
  onAutoCanvas: (item: ActiveCanvasItem) => void;
}

interface ToolStep {
  tool: string;
  label: string;
  state: 'running' | 'ok' | 'error';
  summary?: string;
}

const STARTER_CHIPS = [
  {
    id: 'status',
    label: 'Bugungi holat',
    prompt: 'Bugungi tizim holati, tayyor qoralamalar va nashr diagnostikasini tekshir.',
    icon: Activity,
  },
  {
    id: 'post',
    label: 'Telegram post yozish',
    prompt: 'Telegram uchun bugungi dolzarb mavzuda post tayyorla.',
    icon: PenLine,
  },
  {
    id: 'schedules',
    label: 'Rejalarni tekshirish',
    prompt: 'Bugungi va ertangi barcha rejalarni ko‘rsat.',
    icon: CalendarCheck,
  },
  {
    id: 'comments',
    label: 'Kommentlar holati',
    prompt: 'Atlas inbox va Telegram kommentlar holatini tekshir.',
    icon: MessageSquare,
  },
] as const;

function displayRequest(message: string) {
  const match = /^show creative project\s+([a-f0-9-]+)$/i.exec(message.trim());
  return match
    ? { label: `Creative project ochish (#${match[1].slice(0, 6)})`, projectAction: true }
    : { label: message, projectAction: false };
}

function hasCanvasContent(execution?: AtlasExecution | null): execution is AtlasExecution {
  if (!execution) return false;
  return Boolean(
    execution.workflowId ||
      execution.approval ||
      (execution.data !== undefined && execution.data !== null),
  );
}

function shouldAutoOpenCanvas(execution?: AtlasExecution | null): boolean {
  if (!execution) return false;
  if (
    execution.workflowId ||
    execution.approval ||
    execution.type === 'PROPOSAL' ||
    execution.type === 'IMAGE_ASSET'
  ) {
    return true;
  }
  const data = execution.data;
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    if ('topic' in data && ('text' in data || 'preview' in data)) return true;
    if ('kind' in data && (data.kind === 'carousel' || data.kind === 'video')) return true;
  }
  return false;
}

function ToolStepsPill({ steps, streaming = false }: { steps: ToolStep[]; streaming?: boolean }) {
  if (!steps.length) return null;
  const active = steps.find((s) => s.state === 'running');
  const okCount = steps.filter((s) => s.state === 'ok').length;
  const errCount = steps.filter((s) => s.state === 'error').length;
  const summaryText = streaming && active
    ? active.label
    : errCount > 0 && okCount === 0
      ? `${errCount} ta tekshiruvda xatolik`
      : `${steps.length} ta tekshiruv bajarildi`;

  return (
    <details className={`atlas-tool-pill ${streaming ? 'is-streaming' : ''}`}>
      <summary>
        {streaming && active ? (
          <LoaderCircle size={13} className="is-spinning" aria-hidden="true" />
        ) : (
          <Check size={13} className="atlas-tool-pill-check" aria-hidden="true" />
        )}
        <span>{summaryText}</span>
        <ChevronDown size={13} className="atlas-tool-pill-arrow" aria-hidden="true" />
      </summary>
      <ul className="atlas-tool-pill-list">
        {steps.map((step, idx) => (
          <li key={`${step.tool}:${idx}`} className={`is-${step.state}`}>
            {step.state === 'running' ? (
              <LoaderCircle size={12} className="is-spinning" aria-hidden="true" />
            ) : step.state === 'ok' ? (
              <CheckCircle2 size={12} aria-hidden="true" />
            ) : (
              <XCircle size={12} aria-hidden="true" />
            )}
            <span>{step.summary && step.state !== 'running' ? step.summary : step.label}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function AtlasCommandPanel(props: Props) {
  const authorized = useOwnerSession();
  if (!authorized) {
    return (
      <section className="atlas-chat atlas-chat--unauth">
        <p>Suhbat uchun ish maydoniga ulaning.</p>
        <Link to="/settings">AI sozlamalarini ochish</Link>
      </section>
    );
  }
  return <AtlasChat key={props.conversation.id} {...props} />;
}

function AtlasChat({ conversation, activeCanvasTurnId, onOpenCanvas, onAutoCanvas }: Props) {
  const [turns, setTurns] = useState<AtlasTurn[]>([]);
  const [turnTools, setTurnTools] = useState<Record<string, ToolStep[]>>({});
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pendingMessage, setPendingMessage] = useState('');
  const [liveStatus, setLiveStatus] = useState('');
  const [liveTools, setLiveTools] = useState<ToolStep[]>([]);
  const [liveReply, setLiveReply] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [reload, setReload] = useState(0);

  const lockRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const liveToolsRef = useRef<ToolStep[]>([]);

  const setDraft = useAtlasDraftStore((state) => state.setDraft);
  const clearSubmittedDraft = useAtlasDraftStore((state) => state.clearSubmittedDraft);

  useEffect(() => {
    let cancelled = false;
    getAtlasHistory(conversation.id)
      .then((history) => {
        if (!cancelled) {
          setTurns(history);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError('Suhbat tarixi yuklanmadi. Ulanishni tekshirib, qayta urinib ko‘ring.');
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [conversation.id, reload]);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (turns.length || busy || liveReply) {
      bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
    }
  }, [turns, busy, liveTools, liveReply]);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [conversation.draft]);

  async function copyReply(id: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((current) => (current === id ? null : current));
      }, 1600);
    } catch {
      /* clipboard may be unavailable */
    }
  }

  function stopStreaming() {
    abortRef.current?.abort();
  }

  async function sendMessage(overrideText?: string) {
    const raw = overrideText ?? conversation.draft;
    const trimmed = raw.trim();
    if (!trimmed || lockRef.current || loading) return;

    lockRef.current = true;
    setBusy(true);
    setError('');
    setPendingMessage(trimmed);
    setLiveStatus('Atlas o‘ylamoqda...');
    liveToolsRef.current = [];
    setLiveTools([]);
    setLiveReply('');

    if (overrideText === undefined) {
      clearSubmittedDraft(conversation.id, raw);
    }

    const controller = new AbortController();
    abortRef.current = controller;
    const requestId = crypto.randomUUID();

    try {
      const result = await streamAtlasPlan(
        {
          conversationId: conversation.id,
          requestId,
          message: trimmed,
          model: conversation.model,
        },
        (event) => {
          if (event.type === 'thinking') {
            setLiveStatus(event.message);
          } else if (event.type === 'tool_call') {
            setLiveStatus(event.label);
            const next: ToolStep[] = [
              ...liveToolsRef.current,
              { tool: event.tool, label: event.label, state: 'running' },
            ];
            liveToolsRef.current = next;
            setLiveTools(next);
          } else if (event.type === 'tool_result') {
            const next = [...liveToolsRef.current];
            for (let i = next.length - 1; i >= 0; i--) {
              if (next[i].tool === event.tool && next[i].state === 'running') {
                next[i] = {
                  ...next[i],
                  state: event.ok ? 'ok' : 'error',
                  summary: event.summary,
                };
                break;
              }
            }
            liveToolsRef.current = next;
            setLiveTools(next);
          } else if (event.type === 'delta') {
            setLiveReply((prev) => prev + event.text);
          }
        },
        controller.signal,
      );

      const recordedTools = [...liveToolsRef.current];
      if (recordedTools.length > 0) {
        setTurnTools((prev) => ({ ...prev, [requestId]: recordedTools }));
      }

      setTurns((current) => [
        ...current,
        {
          requestId,
          message: trimmed,
          reply: result.reply,
          provider: result.provider ?? null,
          model: result.model ?? null,
          status: result.execution?.type === 'DEFERRED' ? 'DEFERRED' : 'COMPLETED',
          execution: result.execution,
          createdAt: new Date().toISOString(),
        },
      ]);

      if (hasCanvasContent(result.execution) && shouldAutoOpenCanvas(result.execution)) {
        onAutoCanvas({
          turnId: requestId,
          execution: result.execution,
          request: trimmed,
        });
      }
    } catch (err) {
      if (controller.signal.aborted) {
        setError('So‘rov to‘xtatildi.');
      } else {
        setError(
          apiFeedback(
            err,
            'Buyruq natijasi kelmadi. Qayta yuborishdan oldin suhbat tarixini tekshiring.',
          ),
        );
        if (overrideText === undefined) setDraft(raw);
      }
      setLoading(true);
      setReload((value) => value + 1);
    } finally {
      lockRef.current = false;
      abortRef.current = null;
      setBusy(false);
      setPendingMessage('');
      setLiveStatus('');
      liveToolsRef.current = [];
      setLiveTools([]);
      setLiveReply('');
    }
  }

  const isEmpty = !loading && turns.length === 0 && !busy;
  const canSubmit = Boolean(conversation.draft.trim()) && !busy && !loading;

  return (
    <section className="atlas-chat">
      <div className="atlas-chat-stream custom-scrollbar">
        <div className="atlas-chat-inner">
          {loading && (
            <p className="atlas-stream-loading" role="status">
              <LoaderCircle size={16} className="is-spinning" aria-hidden="true" />
              Suhbat yuklanmoqda…
            </p>
          )}

          {isEmpty && (
            <div className="atlas-empty-hero">
              <div className="atlas-hero-emblem" aria-hidden="true">
                <Orbit size={30} strokeWidth={1.6} />
              </div>
              <h1>Bugun nimada yordam beray?</h1>
              <div className="atlas-starter-chips">
                {STARTER_CHIPS.map((chip) => {
                  const Icon = chip.icon;
                  return (
                    <button
                      key={chip.id}
                      type="button"
                      className="atlas-starter-chip"
                      onClick={() => void sendMessage(chip.prompt)}
                    >
                      <Icon size={15} aria-hidden="true" />
                      <span>{chip.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {turns.map((turn, index) => {
            const req = displayRequest(turn.message);
            const isLast = index === turns.length - 1;
            const steps = turnTools[turn.requestId] ?? [];
            const canvasReady = hasCanvasContent(turn.execution);
            const canvasMeta = canvasReady ? describeExecution(turn.execution!) : null;
            const isCanvasOpen = activeCanvasTurnId === turn.requestId;

            return (
              <div className="atlas-turn" key={turn.requestId}>
                <div className={`atlas-user-bubble ${req.projectAction ? 'is-action' : ''}`}>
                  {req.projectAction && <FolderKanban size={15} aria-hidden="true" />}
                  <span>{req.label}</span>
                </div>

                <div className="atlas-assistant-row">
                  <span className="atlas-assistant-icon" aria-hidden="true">
                    <Sparkles size={15} />
                  </span>
                  <div className="atlas-assistant-content">
                    <div className="atlas-assistant-meta">
                      <strong>Atlas</strong>
                      {turn.model && <span>{turn.model}</span>}
                    </div>

                    {steps.length > 0 && <ToolStepsPill steps={steps} />}

                    {turn.reply ? (
                      <SafeMarkdown text={turn.reply} />
                    ) : (
                      <p className="atlas-turn-pending-text" role="status">
                        {taskStatus(turn.status)}
                      </p>
                    )}

                    {canvasReady && canvasMeta && (
                      <button
                        type="button"
                        className={`atlas-canvas-trigger ${isCanvasOpen ? 'is-open' : ''}`}
                        onClick={() =>
                          onOpenCanvas({
                            turnId: turn.requestId,
                            execution: turn.execution!,
                            request: turn.message,
                          })
                        }
                      >
                        <span className="atlas-canvas-trigger-left">
                          <Sparkles size={15} aria-hidden="true" />
                          <span>
                            <strong>{canvasMeta.title}</strong>
                            <small>{canvasMeta.badge}</small>
                          </span>
                        </span>
                        <span className="atlas-canvas-trigger-cta">
                          Canvas’da ochish <ArrowRight size={14} aria-hidden="true" />
                        </span>
                      </button>
                    )}

                    {turn.reply && (
                      <div className="atlas-msg-actions">
                        <button
                          type="button"
                          className="atlas-msg-action"
                          onClick={() => void copyReply(turn.requestId, turn.reply!)}
                        >
                          {copiedId === turn.requestId ? (
                            <>
                              <Check size={13} aria-hidden="true" /> Nusxalandi
                            </>
                          ) : (
                            <>
                              <Copy size={13} aria-hidden="true" /> Nusxalash
                            </>
                          )}
                        </button>
                        {isLast && !busy && (
                          <button
                            type="button"
                            className="atlas-msg-action"
                            onClick={() => void sendMessage(turn.message)}
                          >
                            <RotateCw size={13} aria-hidden="true" /> Qayta urinish
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            );
          })}

          {busy && (
            <div className="atlas-turn atlas-turn--streaming">
              {pendingMessage && (
                <div className="atlas-user-bubble">
                  <span>{pendingMessage}</span>
                </div>
              )}
              <div className="atlas-assistant-row">
                <span className="atlas-assistant-icon is-pulsing" aria-hidden="true">
                  <Sparkles size={15} />
                </span>
                <div className="atlas-assistant-content">
                  <div className="atlas-assistant-meta">
                    <strong>Atlas</strong>
                    <span>jonli</span>
                  </div>
                  {liveTools.length > 0 ? (
                    <ToolStepsPill steps={liveTools} streaming />
                  ) : (
                    <div className="atlas-thinking-line" role="status">
                      <LoaderCircle size={14} className="is-spinning" aria-hidden="true" />
                      <span>{liveStatus || 'Atlas o‘ylamoqda...'}</span>
                    </div>
                  )}
                  {liveReply && <SafeMarkdown text={liveReply} />}
                </div>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>
      </div>

      <div className="atlas-composer-wrap">
        <div className="atlas-composer-inner">
          {error && (
            <div role="alert" className="atlas-error-banner">
              <span>{error}</span>
              <button
                type="button"
                disabled={loading || busy}
                onClick={() => {
                  setError('');
                  setLoading(true);
                  setReload((value) => value + 1);
                }}
              >
                Yangilash
              </button>
            </div>
          )}

          <div className="atlas-composer-box">
            <textarea
              ref={textareaRef}
              className="atlas-composer-input custom-scrollbar"
              value={conversation.draft}
              placeholder="Atlas'ga savol yoki vazifa yozing..."
              aria-label="Atlas'ga savol yoki vazifa yozing"
              rows={1}
              disabled={loading}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (
                  event.key === 'Enter' &&
                  !event.shiftKey &&
                  !event.nativeEvent.isComposing &&
                  canSubmit
                ) {
                  event.preventDefault();
                  void sendMessage();
                }
              }}
            />
            {busy ? (
              <button
                type="button"
                className="atlas-send-btn is-stop"
                aria-label="To‘xtatish"
                title="To‘xtatish"
                onClick={stopStreaming}
              >
                <Square size={14} fill="currentColor" aria-hidden="true" />
              </button>
            ) : (
              <button
                type="button"
                className="atlas-send-btn"
                aria-label="Yuborish"
                title="Yuborish"
                disabled={!canSubmit}
                onClick={() => void sendMessage()}
              >
                <ArrowUp size={18} strokeWidth={2.2} aria-hidden="true" />
              </button>
            )}
          </div>
          <p className="atlas-composer-hint">Enter — yuborish · Shift+Enter — yangi qator</p>
        </div>
      </div>
    </section>
  );
}
