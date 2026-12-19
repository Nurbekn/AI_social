import { lazy, Suspense, useEffect, useState } from 'react';
import {
  Activity,
  CheckCircle2,
  FileText,
  FolderKanban,
  ShieldAlert,
  SlidersHorizontal,
  Sparkles,
  X,
} from 'lucide-react';
import {
  describeExecution,
  type ActiveCanvasItem,
  type AtlasDrawerMode,
} from './executionMeta';
import { AtlasExecutionCard } from './AtlasExecutionCard';
import { apiRequest } from '../../services/apiClient';
import { getPlannerTasks } from '../../services/plannerApi';
import type { PlannerTask } from '../planner/planner.types';

const PromptImprovementPanel = lazy(() =>
  import('./PromptImprovementPanel').then((module) => ({
    default: module.PromptImprovementPanel,
  })),
);
const LiveDashboard = lazy(() =>
  import('./LiveDashboard').then((module) => ({ default: module.LiveDashboard })),
);

function todayTashkentKey(): string {
  const parts = new Intl.DateTimeFormat('en', {
    timeZone: 'Asia/Tashkent',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '01';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

function formatClock(iso: string, tz = 'Asia/Tashkent'): string {
  try {
    return new Intl.DateTimeFormat('en-GB', {
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
      timeZone: tz,
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

function statusChip(status: PlannerTask['status']): string {
  if (status === 'completed') return '✅ Joylandi';
  if (status === 'failed' || status === 'cancelled') return '⚠️ Xato';
  return '⏳ Kutilmoqda';
}

function AtlasTodayPanel() {
  const [tasks, setTasks] = useState<PlannerTask[]>([]);
  const [timezone, setTimezone] = useState('Asia/Tashkent');
  const [igOutcome, setIgOutcome] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const controller = new AbortController();
    const today = todayTashkentKey();
    void Promise.all([
      getPlannerTasks(today, controller.signal).catch(() => ({ tasks: [], timezone: 'Asia/Tashkent' })),
      apiRequest<{ outcome?: string } | null>('/api/video/reels/daily-status', 'GET', 10_000, undefined, 'json', controller.signal).catch(() => null),
    ]).then(([planner, daily]) => {
      if (controller.signal.aborted) return;
      setTasks(planner.tasks);
      if (planner.timezone) setTimezone(planner.timezone);
      setIgOutcome(daily?.outcome ?? null);
      setLoading(false);
    });
    return () => controller.abort();
  }, []);

  if (loading) {
    return <p className="atlas-canvas-empty" role="status">Bugungi ishlar yuklanmoqda…</p>;
  }

  const tgSlots = tasks
    .filter((t) => t.kind === 'publication-slot' && t.platform === 'telegram')
    .sort((a, b) => +new Date(a.scheduledAt) - +new Date(b.scheduledAt));
  const systemTasks = tasks
    .filter((t) => t.kind !== 'publication-slot' && t.kind !== 'instagram-daily-prep' && t.kind !== 'instagram-daily-fallback')
    .slice(0, 8);
  const igLabel =
    igOutcome === 'REEL_PUBLISHED' || igOutcome === 'AUTO_POST_PUBLISHED'
      ? '✅ Joylandi'
      : igOutcome === 'SKIPPED'
        ? '⚠️ Xato'
        : '⏳ Kutilmoqda';

  return (
    <div style={{ display: 'grid', gap: 14 }}>
      <section style={{ display: 'grid', gap: 8 }}>
        <strong style={{ fontSize: 13 }}>📸 Instagram Avto-Reel</strong>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border-color)' }}>
          <span><strong>10:00</strong> · Kunlik Avto-Reel</span>
          <span style={{ fontSize: 12.5, fontWeight: 600 }}>{igLabel}</span>
        </div>
      </section>

      <section style={{ display: 'grid', gap: 8 }}>
        <strong style={{ fontSize: 13 }}>✈️ Bugungi Telegram postlari ({tgSlots.length})</strong>
        {tgSlots.length === 0 ? (
          <p className="atlas-canvas-empty" style={{ padding: 8 }}>Bugun uchun rejalangan Telegram sloti yo‘q.</p>
        ) : (
          tgSlots.map((slot) => (
            <div key={slot.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border-color)' }}>
              <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <strong>{formatClock(slot.scheduledAt, timezone)}</strong> · {slot.title}
              </span>
              <span style={{ fontSize: 12.5, fontWeight: 600, whiteSpace: 'nowrap' }}>{statusChip(slot.status)}</span>
            </div>
          ))
        )}
      </section>

      <section style={{ display: 'grid', gap: 8 }}>
        <strong style={{ fontSize: 13 }}>⚙️ Avtomatik tizim faoliyati ({systemTasks.length})</strong>
        {systemTasks.length === 0 ? (
          <p className="atlas-canvas-empty" style={{ padding: 8 }}>Bugun uchun tizim vazifalari topilmadi.</p>
        ) : (
          systemTasks.map((item) => (
            <div key={item.id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, padding: '8px 12px', borderRadius: 10, border: '1px solid var(--border-color)' }}>
              <span style={{ fontSize: 12.5, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                <strong>{formatClock(item.scheduledAt, timezone)}</strong> · {item.title}
              </span>
              <span style={{ fontSize: 12, opacity: 0.85, whiteSpace: 'nowrap' }}>
                {item.status === 'completed' ? '✅ Bajarildi' : item.status === 'failed' ? '⚠️ Xato' : '⏳ Rejada'}
              </span>
            </div>
          ))
        )}
      </section>
    </div>
  );
}

interface AtlasCanvasDrawerProps {
  mode: AtlasDrawerMode;
  canvas: ActiveCanvasItem | null;
  onClose: () => void;
}

export function AtlasCanvasDrawer({ mode, canvas, onClose }: AtlasCanvasDrawerProps) {
  useEffect(() => {
    if (mode === 'closed') return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, onClose]);

  if (mode === 'closed') return null;

  const meta = canvas ? describeExecution(canvas.execution) : null;
  const headerTitle =
    mode === 'today'
      ? 'Bugungi ishlar'
      : mode === 'activity'
        ? 'Jamoa faoliyati'
        : mode === 'prompts'
          ? 'Agent promptlari'
          : (meta?.title ?? 'Canvas');
  const headerBadge =
    mode === 'today'
      ? 'Bugun'
      : mode === 'activity'
        ? 'Jonli'
        : mode === 'prompts'
          ? 'Sozlama'
          : (meta?.badge ?? 'Tayyor');

  const HeaderIcon =
    mode === 'today'
      ? CheckCircle2
      : mode === 'activity'
        ? Activity
        : mode === 'prompts'
          ? SlidersHorizontal
          : meta?.kind === 'draft'
            ? FileText
            : meta?.kind === 'project'
              ? FolderKanban
              : meta?.kind === 'approval'
                ? ShieldAlert
                : Sparkles;

  return (
    <>
      <button
        type="button"
        className="atlas-drawer-backdrop"
        aria-label="Canvas panelini yopish"
        onClick={onClose}
      />
      <aside className="atlas-canvas-drawer" aria-label={headerTitle}>
        <header className="atlas-canvas-header">
          <div className="atlas-canvas-title">
            <span className="atlas-canvas-icon">
              <HeaderIcon size={15} aria-hidden="true" />
            </span>
            <strong>{headerTitle}</strong>
            <span className="atlas-canvas-badge">{headerBadge}</span>
          </div>
          <button
            type="button"
            className="atlas-canvas-close"
            aria-label="Panelni yopish"
            onClick={onClose}
          >
            <X size={16} />
          </button>
        </header>
        <div className="atlas-canvas-body custom-scrollbar">
          {mode === 'today' ? (
            <AtlasTodayPanel />
          ) : mode === 'canvas' ? (
            canvas ? (
              <AtlasExecutionCard
                key={canvas.turnId}
                execution={canvas.execution}
                request={canvas.request}
              />
            ) : (
              <p className="atlas-canvas-empty">Ko‘rsatish uchun faol element tanlanmagan.</p>
            )
          ) : (
            <Suspense fallback={<p className="atlas-canvas-empty" role="status">Yuklanmoqda…</p>}>
              {mode === 'activity' ? <LiveDashboard /> : <PromptImprovementPanel />}
            </Suspense>
          )}
        </div>
      </aside>
    </>
  );
}
