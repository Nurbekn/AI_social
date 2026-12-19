import { taskMessage, taskStatus } from '../../components/common/taskFeedback';
import { OfficeReport } from '../inbox/OfficeReport';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ExternalLink, FolderKanban, FileText, CalendarClock, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { controlAtlasTask, inspectAtlasWorkflow, startAtlasWorkflow } from '../../services/atlasApi';
import type { AtlasApproval, AtlasExecution, AtlasWorkflow, PromptProposal } from '../../services/atlasApi';
import { assetKinds, type DraftImageAsset, type DraftImages } from '../../services/imageAssetApi';
import { approvalApi } from '../../services/approvalApi';
import { PromptProposalCard } from './PromptProposalCard';

function scheduleZone(data: unknown) {
  return data && typeof data === 'object' && 'timezone' in data && typeof data.timezone === 'string'
    ? data.timezone : undefined;
}

const UZ_MONTHS = ['yan', 'fev', 'mar', 'apr', 'may', 'iyun', 'iyul', 'avg', 'sen', 'okt', 'noy', 'dek'] as const;

function localTime(value: string, timeZone?: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).formatToParts(date);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  const monthIdx = Number(part('month')) - 1;
  const month = UZ_MONTHS[monthIdx] ?? part('month');
  return `${part('day')} ${month}, ${part('hour')}:${part('minute')}`;
}

function failureReasonBadge(detail?: string | null): string | undefined {
  if (!detail) return undefined;
  if (/GEMINI.*503|HTTP_503/i.test(detail)) return 'Gemini API band (503)';
  if (/HTTP_429|rate.limit|quota|budget exhausted/i.test(detail)) return 'AI limiti tugadi (429)';
  if (/HTTP_50[024]/i.test(detail)) return 'AI provayderi band';
  if (/NO_ELIGIBLE_PROVIDER/i.test(detail)) return 'Faol model topilmadi';
  if (/PROVIDER_UNAVAILABLE/i.test(detail)) return 'AI xizmati mavjud emas';
  if (/timeout|ETIMEDOUT|aborted/i.test(detail)) return 'So‘rov vaqti tugadi';
  if (/invalid .*JSON|invalid response/i.test(detail)) return 'Noto‘g‘ri AI javobi';
  if (/emergency stop/i.test(detail)) return 'Emergency stop faol';
  if (/scheduler/i.test(detail)) return 'Rejalashtiruvchi o‘chiq';
  if (/dependency/i.test(detail)) return 'Oldingi bosqich kutilmoqda';
  return undefined;
}

const STEP_LABELS: Record<string, { active: string; done: string; idle: string }> = {
  'editorial-plan': { active: 'Reja tuzilmoqda', done: 'Reja tuzildi', idle: 'Reja tuzish' },
  'editorial-copy': { active: 'Matn yozilmoqda', done: 'Matn yozildi', idle: 'Matn yozish' },
  'editorial-review': { active: 'Matn tekshirilmoqda', done: 'Matn tekshirildi', idle: 'Matn tekshirish' },
  'visual-brief': { active: 'Vizual reja tuzilmoqda', done: 'Vizual reja tayyor', idle: 'Vizual reja' },
  'visual-generate': { active: 'Vizual yaratilmoqda', done: 'Vizual yaratildi', idle: 'Vizual yaratish' },
  'creative-brief': { active: 'Vizual reja tuzilmoqda', done: 'Vizual reja tayyor', idle: 'Vizual reja' },
  'creative-generate': { active: 'Vizual yaratilmoqda', done: 'Vizual yaratildi', idle: 'Vizual yaratish' },
  research: { active: 'Tadqiqot qilinmoqda', done: 'Tadqiqot tugadi', idle: 'Tadqiqot' },
  collect: { active: 'Manbalar yig‘ilmoqda', done: 'Manbalar yig‘ildi', idle: 'Manbalar yig‘ish' },
  analyze: { active: 'Tahlil qilinmoqda', done: 'Tahlil tugadi', idle: 'Tahlil qilish' },
  plan: { active: 'Rejalashtirilmoqda', done: 'Rejalashtirildi', idle: 'Rejalashtirish' },
  render: { active: 'Media render qilinmoqda', done: 'Media tayyor', idle: 'Media render' },
  review: { active: 'Ko‘rib chiqilmoqda', done: 'Ko‘rib chiqildi', idle: 'Ko‘rib chiqish' },
};

function stepTitle(key: string, status: string): string {
  const mapped = STEP_LABELS[key];
  if (mapped) {
    if (status === 'COMPLETED') return mapped.done;
    if (status === 'RUNNING') return mapped.active;
    return mapped.idle;
  }
  const readable = key.replace(/[-_]+/g, ' ').trim();
  return readable ? readable.charAt(0).toUpperCase() + readable.slice(1) : 'Bosqich';
}

function stepTone(status: string): 'ok' | 'active' | 'warn' | 'danger' | 'idle' {
  if (status === 'COMPLETED') return 'ok';
  if (status === 'RUNNING') return 'active';
  if (['QUEUED', 'WAITING_DEPENDENCY', 'WAITING_APPROVAL', 'DEFERRED', 'PAUSED'].includes(status)) return 'warn';
  if (['FAILED', 'INTERRUPTED', 'CANCELLED'].includes(status)) return 'danger';
  return 'idle';
}

function resultDestination(data: unknown, request: string) {
  if (data && typeof data === 'object' && 'id' in data && typeof data.id === 'string') {
    if ('kind' in data && (data.kind === 'carousel' || data.kind === 'video'))
      return { label: 'Loyihani ochish', path: `/studio${data.kind === 'video' ? '/video?' : '?view=carousel&'}project=${encodeURIComponent(data.id)}` };
    if ('topic' in data && 'text' in data)
      return { label: 'Qoralamani ochish', path: `/studio?draft=${encodeURIComponent(data.id)}` };
  }
  if (/bugungi|ertaga|jadval|schedule|agenda/i.test(request)) return { label: 'Taqvimni ochish', path: '/planner' };
  return undefined;
}

function renderStructuredData(data: unknown) {
  if (!data || typeof data !== 'object') return null;

  // Publishing diagnostics card
  if ('blockers' in data && Array.isArray(data.blockers) && 'readyDrafts' in data) {
    const diag = data as {
      blockers: string[];
      readyDrafts?: {
        telegram?: { eligible: number; totalUnpublished: number };
        instagram?: { eligible: number; totalUnpublished: number };
      };
      nextSlots?: Array<{ platform: string; clock: string; status: string }>;
    };
    return (
      <div className="atlas-data-card">
        <div className="atlas-data-header">
          {diag.blockers.length === 0 ? (
            <><CheckCircle2 size={16} /> <strong>Avtomatik nashr tayyor</strong></>
          ) : (
            <><AlertTriangle size={16} /> <strong>{diag.blockers.length} ta cheklov aniqlandi</strong></>
          )}
          <Link className="atlas-inline-link" to="/settings">Sozlamalar</Link>
        </div>
        {diag.blockers.length > 0 && (
          <ul className="atlas-data-list">
            {diag.blockers.map((item) => <li key={item}>{item}</li>)}
          </ul>
        )}
        {diag.readyDrafts && (
          <div className="atlas-badge-row">
            <span className="atlas-badge">
              Telegram tayyor: {diag.readyDrafts.telegram?.eligible ?? 0} / {diag.readyDrafts.telegram?.totalUnpublished ?? 0}
            </span>
            <span className="atlas-badge">
              Instagram tayyor: {diag.readyDrafts.instagram?.eligible ?? 0} / {diag.readyDrafts.instagram?.totalUnpublished ?? 0}
            </span>
          </div>
        )}
      </div>
    );
  }

  // Single draft preview
  if ('id' in data && typeof data.id === 'string' && 'topic' in data && typeof data.topic === 'string' && ('text' in data || 'preview' in data)) {
    const draft = data as { id: string; topic: string; platform?: string | null; revision?: number; automaticHold?: boolean; text?: string; preview?: string };
    return (
      <div className="atlas-data-card">
        <div className="atlas-data-header">
          <FileText size={16} />
          <strong>{draft.topic}</strong>
          <div className="atlas-badge-row">
            {draft.platform && <span className="atlas-badge">{draft.platform}</span>}
            {draft.revision != null && <span className="atlas-badge">v{draft.revision}</span>}
            {draft.automaticHold && <span className="atlas-badge is-warn">Kutishda</span>}
          </div>
        </div>
        {(draft.preview || draft.text) && (
          <p className="atlas-data-preview">{(draft.preview ?? draft.text ?? '').slice(0, 260)}</p>
        )}
        <Link className="atlas-inline-link" to={`/studio/content-bank?draft=${encodeURIComponent(draft.id)}`}>
          Qoralamani ochish <ExternalLink size={12} />
        </Link>
      </div>
    );
  }

  // Single publication receipt
  if ('publicationId' in data && 'status' in data && typeof data.status === 'string') {
    const pub = data as { publicationId: string; status: string; url?: string | null };
    return (
      <div className="atlas-data-card">
        <div className="atlas-data-header">
          <strong>Nashr holati</strong>
          <span className={`atlas-badge ${pub.status === 'PUBLISHED' ? 'is-ok' : 'is-warn'}`}>{pub.status}</span>
        </div>
        {pub.url && (
          <a className="atlas-inline-link" href={pub.url} target="_blank" rel="noreferrer">
            Postni ochish <ExternalLink size={12} />
          </a>
        )}
      </div>
    );
  }

  // Array of drafts or scheduled jobs
  if (Array.isArray(data) && data.length > 0 && data.every((item) => item && typeof item === 'object')) {
    const first = data[0] as Record<string, unknown>;
    if ('topic' in first && 'id' in first) {
      return (
        <div className="atlas-data-card">
          <div className="atlas-data-header">
            <FileText size={16} />
            <strong>Qoralamalar ({data.length})</strong>
            <Link className="atlas-inline-link" to="/studio/content-bank">Barchasi</Link>
          </div>
          <div className="atlas-data-rows">
            {(data as Array<{ id: string; topic: string; platform?: string | null; revision?: number; automaticHold?: boolean; preview?: string }>).slice(0, 8).map((draft) => (
              <div className="atlas-data-row" key={draft.id}>
                <div className="atlas-data-row-main">
                  <Link to={`/studio/content-bank?draft=${encodeURIComponent(draft.id)}`}>{draft.topic}</Link>
                  {draft.preview && <small>{draft.preview.slice(0, 110)}</small>}
                </div>
                <div className="atlas-badge-row">
                  {draft.platform && <span className="atlas-badge">{draft.platform}</span>}
                  {draft.revision != null && <span className="atlas-badge">v{draft.revision}</span>}
                  {draft.automaticHold && <span className="atlas-badge is-warn">Kutishda</span>}
                </div>
              </div>
            ))}
          </div>
        </div>
      );
    }
    if ('runAt' in first || 'scheduledAt' in first) {
      return (
        <div className="atlas-data-card">
          <div className="atlas-data-header">
            <CalendarClock size={16} />
            <strong>Jadval ({data.length})</strong>
            <Link className="atlas-inline-link" to="/planner">Taqvim</Link>
          </div>
          <div className="atlas-data-rows">
            {(data as Array<{ id?: string; kind?: string; platform?: string; status?: string; runAt?: string; scheduledAt?: string }>).slice(0, 8).map((item, idx) => (
              <div className="atlas-data-row" key={item.id ?? idx}>
                <span>{item.platform ?? item.kind ?? 'vazifa'}</span>
                <small>{item.runAt ? localTime(item.runAt) : item.scheduledAt ? localTime(item.scheduledAt) : ''}</small>
                {item.status && <span className="atlas-badge">{item.status}</span>}
              </div>
            ))}
          </div>
        </div>
      );
    }
  }

  return null;
}

export function AtlasExecutionCard({ execution, request }: { execution: AtlasExecution; request: string }) {
  const timezone = scheduleZone(execution.data);
  const imageResult = execution.type === 'IMAGE_ASSET' ? execution.data as DraftImageAsset : null;
  const imageHistory = execution.type === 'IMAGE_ASSETS' ? execution.data as DraftImages : null;
  const destination = resultDestination(execution.data, request);
  if (!execution.data && !execution.workflowId && !execution.approval && !destination) return null;
  const project = execution.data && typeof execution.data === 'object' && 'id' in execution.data && typeof execution.data.id === 'string' &&
    'kind' in execution.data && (execution.data.kind === 'carousel' || execution.data.kind === 'video') ? execution.data : null;
  const projectTitle = project && 'title' in project && typeof project.title === 'string' ? project.title : 'Media loyiha';
  const projectStatus = project && 'status' in project && typeof project.status === 'string' ? project.status : 'Tayyor';
  return <div className="atlas-execution">
    {project && destination && <div className="atlas-artifact-card"><div className="atlas-artifact-main">
      <div className="atlas-artifact-icon"><FolderKanban size={21} /></div>
      <div className="atlas-artifact-info"><strong>{projectTitle}</strong><span className="atlas-artifact-status">{projectStatus}</span>
        <small>{project.kind === 'video' ? 'Video' : 'Carousel'} · ID: {String(project.id).slice(0, 8)}</small></div>
      <Link className="atlas-artifact-open" to={destination.path}>Loyihani ochish <ExternalLink size={14} /></Link>
    </div><details><summary>Texnik tafsilotlar</summary><pre>{JSON.stringify(execution.data, null, 2)}</pre></details></div>}
    {destination && !project && !execution.workflowId && <Link className="ui-button ui-button--secondary" to={destination.path}>{destination.label}</Link>}
    {execution.approval && <ApprovalCard proposed={execution.approval} />}
    {execution.type === 'PROPOSAL' && execution.data ?
      <PromptProposalCard proposal={execution.data as PromptProposal} instruction={request.slice(0, 2000)} /> : null}
    {imageResult && <p>{assetKinds[imageResult.kind]} · {imageResult.status.toLowerCase()}{' '}
      <Link to={`/studio/content-bank?draft=${encodeURIComponent(imageResult.draftId)}&images=1`}>Rasmlarni ko‘rish</Link>
    </p>}
    {imageHistory && <p>{imageHistory.assets.length} ta so‘nggi rasm{' '}
      <Link to={`/studio/content-bank?draft=${encodeURIComponent(imageHistory.draftId)}&images=1`}>Rasmlarni ko‘rish</Link>
    </p>}
    <OfficeReport value={execution.data} />
    {!project && !imageResult && !imageHistory && execution.type !== 'PROPOSAL' && renderStructuredData(execution.data)}
    {execution.workflowId && <WorkflowCard id={execution.workflowId} timezone={timezone} />}
    {execution.data != null && !project && !imageResult && !imageHistory && execution.type !== 'PROPOSAL' &&
      <details className="atlas-tech-details"><summary>Texnik tafsilotlar</summary><pre>{JSON.stringify(execution.data, null, 2)}</pre></details>}
  </div>;
}

function ApprovalCard({ proposed }: { proposed: AtlasApproval }) {
  const [approval, setApproval] = useState(proposed);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    approvalApi.get(proposed.id).then((current) => { if (active) setApproval(current); })
      .catch(() => { if (active) setError('Tasdiq holati yuklanmadi. Qayta ochib ko‘ring.'); });
    return () => { active = false; };
  }, [proposed.id]);

  async function decide(accept: boolean) {
    setBusy(true);
    setError('');
    try {
      await (accept ? approvalApi.approve(proposed.id) : approvalApi.reject(proposed.id));
      setApproval(await approvalApi.get(proposed.id));
    } catch {
      setError('Qaror saqlanmadi. Tasdiq holati yoki versiya o‘zgargan bo‘lishi mumkin.');
      try { setApproval(await approvalApi.get(proposed.id)); } catch { /* Keep the visible error. */ }
    } finally {
      setBusy(false);
    }
  }

  return <section>
    <p>{approval.reason} · {approval.status === 'PENDING' ? 'Tasdiq kutilmoqda' : approval.status}</p>
    <p>Kutilgan versiya {approval.expectedRevision}</p>
    {approval.payload != null && <details><summary>Texnik tafsilotlar</summary><pre>{JSON.stringify(approval.payload, null, 2)}</pre></details>}
    {approval.proposedPrompt && <details><summary>Taklif qilingan prompt</summary><pre>{approval.proposedPrompt}</pre></details>}
    {approval.status === 'PENDING' && <div className="prompt-proposal-actions">
      <button type="button" disabled={busy} onClick={() => void decide(false)}>Rad etish</button>
      <button type="button" disabled={busy} onClick={() => void decide(true)}>Tasdiqlash</button>
    </div>}
    {error && <p role="alert">{error}</p>}
  </section>;
}

function WorkflowCard({ id, timezone }: { id: string; timezone?: string }) {
  const [workflow, setWorkflow] = useState<AtlasWorkflow>();
  const [error, setError] = useState('');
  const [busyTask, setBusyTask] = useState('');
  const [refresh, setRefresh] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const current = await inspectAtlasWorkflow(id, controller.signal);
        if (controller.signal.aborted) return;
        setWorkflow(current);
        if (current.tasks.some(({ status }) => ['QUEUED', 'WAITING_DEPENDENCY', 'RUNNING', 'DEFERRED'].includes(status)))
          timer = setTimeout(() => void load(), 12000);
      } catch {
        if (!controller.signal.aborted) setError('Vazifaning holatini yuklab bo‘lmadi. Ulanishni tekshiring.');
      }
    }
    void load();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [id, refresh]);

  async function control(taskId: string, action: 'pause' | 'cancel' | 'retry') {
    setBusyTask(taskId);
    setError('');
    try { await controlAtlasTask(taskId, action); }
    catch { setError('Vazifa holati o‘zgargan bo‘lishi mumkin. Yangilab ko‘ring.'); }
    finally { setBusyTask(''); setRefresh((value) => value + 1); }
  }

  async function start() {
    setBusyTask(id);
    setError('');
    try { setWorkflow(await startAtlasWorkflow(id)); }
    catch { setError('Vazifa ishga tushmadi. Jamoa va AI ulanishini tekshiring.'); }
    finally { setBusyTask(''); setRefresh((value) => value + 1); }
  }

  return <section className="atlas-workflow">
    <h3 className="atlas-workflow-title">{workflow?.objective ?? 'Vazifa jarayoni'}</h3>
    {!workflow && !error && <div className="aios-skeleton-list" role="status" aria-label="Vazifa yuklanmoqda"><div className="aios-skeleton-card aios-skeleton-card--sm" /><div className="aios-skeleton-card aios-skeleton-card--sm" /></div>}
    {!!workflow?.tasks.length && (() => {
      const done = workflow.tasks.filter(task => task.status === 'COMPLETED').length;
      const total = workflow.tasks.length;
      const pct = Math.round((done / total) * 100);
      return (
        <div className="atlas-progress">
          <div
            className="atlas-progress-track"
            role="progressbar"
            aria-label="Vazifa bosqichlari"
            aria-valuemin={0}
            aria-valuemax={total}
            aria-valuenow={done}
          >
            <div className="atlas-progress-fill" style={{ width: `${pct}%` }} />
          </div>
          <small>{done} / {total} bosqich tayyor</small>
        </div>
      );
    })()}
    {workflow && !workflow.startedAt && <button type="button" disabled={!!busyTask} onClick={() => void start()}>Vazifani boshlash</button>}
    {error && <p role="alert">{error} <button type="button" onClick={() => { setError(''); setRefresh((value) => value + 1); }}>Yangilash</button></p>}
    {workflow?.draftStatus && <p>{workflow.draft
      ? <>Qoralama tayyor · {workflow.draft.platform} · {workflow.draft.language === 'uz' ? 'O‘zbekcha' : 'Inglizcha'} · Versiya {workflow.draft.revision}{' '}
        <Link to={`/studio/content-bank?draft=${encodeURIComponent(workflow.draft.id)}`}>Qoralamani tahrirlash</Link></>
      : 'Qoralama hali tayyor emas'}</p>}
    {workflow?.creative && <div>
      <p>{workflow.creative.briefStatus === 'READY' ? 'Vizual reja tayyor' :
        workflow.creative.briefStatus === 'STALE' ? 'Vizual rejani yangilash kerak' : 'Vizual reja hali tayyor emas'}
        {workflow.creative.workflowStatus && ` · ${workflow.creative.workflowStatus.toLowerCase().replaceAll('_', ' ')}`}{' '}
        <Link to={`/studio/content-bank?draft=${encodeURIComponent(workflow.creative.draftId)}&creative=1`}>Qoralamani ochish</Link>
      </p>
      {workflow.creative.detail && <p>{workflow.creative.detail}</p>}
      {workflow.creative.blockers.map(blocker => <p key={blocker}>{taskMessage(blocker)}</p>)}
    </div>}
    {workflow?.studio && <p>Studiya versiyasi {workflow.studio.revision}{' '}
      <Link to={`/studio${workflow.studio.kind === 'video' ? '/video?project=' : '?view=carousel&project='}${encodeURIComponent(workflow.studio.id)}`}>Media loyihasini ochish</Link>
    </p>}
    {workflow?.blockers?.map((blocker) => <p key={blocker}>{taskMessage(blocker)}</p>)}
    {workflow?.opportunities?.map((item) => <div key={item.id}><strong>{item.topic}</strong><p>{item.rationale}</p><small>{item.id}</small></div>)}
    {workflow?.tasks.map((task) => {
      const agent = workflow.agents.find(({ id }) => id === task.agentId);
      const artifact = workflow.results.find(({ id }) => id === task.runId);
      const queued = ['QUEUED', 'WAITING_DEPENDENCY', 'DEFERRED'].includes(task.status);
      const retryable = workflow.startedAt && ['PAUSED', 'FAILED', 'DEFERRED', 'INTERRUPTED'].includes(task.status) && task.attempts < workflow.limits.attempts;
      const tone = stepTone(task.status);
      const label = stepTitle(task.key, task.status);
      const isTroubled = ['FAILED', 'DEFERRED', 'INTERRUPTED'].includes(task.status);
      const reasonBadge = isTroubled ? failureReasonBadge(task.detail) : undefined;
      return <details className="atlas-step-card" key={task.id} open={isTroubled || undefined}>
        <summary className="atlas-step-summary">
          <span className="atlas-step-dot" data-tone={tone} aria-hidden="true" />
          <span className="atlas-step-main">
            <strong>{label}</strong>
            <small>{agent?.name ?? task.agentId}</small>
          </span>
          <span className="atlas-step-status" data-tone={tone}>{taskStatus(task.status)}</span>
        </summary>
        <div className="atlas-step-body">
          {reasonBadge && <span className="atlas-reason-badge" data-tone={tone}>{reasonBadge}</span>}
          <p className="atlas-step-meta">
            <time dateTime={task.runAt}>{localTime(task.runAt, timezone)}</time>
            {timezone ? ` · ${timezone}` : ''}
            {' · '}
            {task.attempts} urinish
          </p>
          {task.detail && <p className="atlas-step-note">{taskMessage(task.detail)}</p>}
          {task.blockers?.map((blocker, index) => <p className="atlas-step-note" key={index}>{taskMessage(blocker)}</p>)}
          {task.recommendedAction && <p className="atlas-step-note">{task.recommendedAction}</p>}
          {task.description && (
            <details className="atlas-step-detail">
              <summary>Batafsil</summary>
              <p>{task.description}</p>
            </details>
          )}
          {task.artifact && <>
            <ul>{task.artifact.report?.map((item, index) => <li key={`${item.source}:${index}`}>{item.source} · {item.status} · {item.newItems} yangi element {item.detail}</li>)}</ul>
            <ul>{task.artifact.evidence?.map((item) => <li key={item.id}>{item.source} · {item.title} · {item.id}</li>)}</ul>
          </>}
          {artifact?.model && <p className="atlas-step-meta">{artifact.provider} · {artifact.model}</p>}
          {artifact?.output && <pre>{artifact.output}</pre>}

          <div className="atlas-task-actions">
            {queued && <button type="button" className="atlas-btn-secondary" disabled={!!busyTask} onClick={() => void control(task.id, 'pause')}>Pauza</button>}
            {(queued || (!!workflow.studio && task.key === 'render' && task.status === 'RUNNING') || ['WAITING_APPROVAL', 'PAUSED', 'FAILED', 'INTERRUPTED'].includes(task.status)) && (
              <button type="button" className="atlas-btn-danger" disabled={!!busyTask} onClick={() => void control(task.id, 'cancel')}>Bekor qilish</button>
            )}
            {retryable && (
              <button type="button" className="atlas-btn-primary" disabled={!!busyTask} onClick={() => void control(task.id, 'retry')}>
                {task.status === 'PAUSED' ? 'Davom etish' : 'Qayta urinish'}
              </button>
            )}
          </div>
        </div>
      </details>;
    })}
  </section>;
}
