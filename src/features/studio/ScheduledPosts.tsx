import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BrandIcon } from '../../components/ui/BrandIcon';
import { contentApi, type ContentDraft } from '../../services/contentApi';
import { getPlannerTasks, pinPlannerSlotDraft } from '../../services/plannerApi';
import { setupApi } from '../../services/setupApi';
import { taskStatusLabels, type PlannerTask } from '../planner/planner.types';

function formatPublicationFailure(reason: string) {
  if (/^(?:Brand )?daily publication limit reached[.!]?$/i.test(reason.trim())) return 'Kunlik nashr limiti to‘lgan';
  if (/^Emergency stop is active[.!]?$/i.test(reason.trim())) return 'Favqulodda to‘xtatish faol';
  return reason;
}

function mediaBadge(status?: PlannerTask['mediaStatus']) {
  if (status === 'ready') return { label: 'Rasm tayyor', tone: 'ok' };
  if (status === 'auto') return { label: 'Avto-media qo‘shiladi', tone: 'blue' };
  if (status === 'text-only') return { label: 'Faqat matn', tone: 'muted' };
  return null;
}

export function ScheduledPosts({ channel }: { channel?: 'telegram' | 'instagram' } = {}) {
  const [date, setDate] = useState('');
  const [tasks, setTasks] = useState<PlannerTask[]>();
  const [drafts, setDrafts] = useState<ContentDraft[]>([]);
  const [timezone, setTimezone] = useState<string>();
  const [error, setError] = useState('');
  const [pinningId, setPinningId] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    async function load() {
      try {
        const zone = timezone ?? (await setupApi.status()).timezone;
        if (request.signal.aborted) return;
        const day = date || new Intl.DateTimeFormat('sv-SE', { timeZone: zone }).format(new Date());
        const [result, allDrafts] = await Promise.all([
          getPlannerTasks(day, request.signal),
          contentApi.list().catch(() => [] as ContentDraft[]),
        ]);
        if (request.signal.aborted) return;
        setTasks(result.tasks.filter(task =>
          (task.kind === 'publication-slot' || task.kind === 'publish-telegram') &&
          task.platform !== 'internal' &&
          (!channel || task.platform === channel),
        ));
        setDrafts(allDrafts);
        setTimezone(zone);
        setDate(day);
        setError('');
      } catch {
        if (!request.signal.aborted) setError('Nashr jadvali yuklanmadi. Ulanishni tekshirib, qayta urinib ko‘ring.');
      }
    }
    void load();
    return () => request.abort();
  }, [channel, date, retry, timezone]);

  async function swapSlotDraft(slotId: string, nextDraftId: string) {
    setPinningId(slotId);
    setError('');
    try {
      await pinPlannerSlotDraft(slotId, nextDraftId || null);
      setRetry((value) => value + 1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Slot qoralamasini almashtirib bo‘lmadi.');
    } finally {
      setPinningId('');
    }
  }

  return <section className="publication-history">
    <div className="studio-actions studio-filter-bar">
      <label className="studio-date-field"><span>Sana</span> <input type="date" value={date} onChange={event => {
        if (event.target.value) { setTasks(undefined); setError(''); setDate(event.target.value); }
      }} /></label>
      <Link className="studio-btn studio-btn--sm" to="/planner">Taqvimni ochish</Link>
    </div>
    {error && <p role="alert">{error} <button onClick={() => setRetry(value => value + 1)}>Qayta urinish</button></p>}
    {!tasks ? <div className="aios-skeleton-list" role="status" aria-label="Jadval yuklanmoqda"><div className="aios-skeleton-card" /><div className="aios-skeleton-card" /></div> :
      !tasks.length ? <p>Bu kunda nashr rejalashtirilmagan.</p> :
      tasks.map(task => {
        const badge = mediaBadge(task.mediaStatus);
        const channelDrafts = drafts.filter((d) => !d.platform || d.platform === task.platform);
        const canSwap = task.kind === 'publication-slot' && task.status === 'scheduled';
        return <article className="publication-history-row" key={task.id}>
          {task.platform !== 'internal' && <BrandIcon brand={task.platform} size={28} />}
          <div className="publication-history-info">
            <strong>{task.title}</strong>
            <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
              <time dateTime={task.scheduledAt}>{new Date(task.scheduledAt).toLocaleTimeString('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })}</time>
              {badge && <span className={`studio-chip studio-chip--${badge.tone}`}>{badge.label}</span>}
              {task.pinned && <span className="studio-chip studio-chip--ok">Tanlangan ✓</span>}
            </div>
            {canSwap && channelDrafts.length > 0 && (
              <div style={{ marginTop: 8 }}>
                <select
                  className="studio-filter"
                  aria-label="Draftni almashtirish"
                  disabled={pinningId === task.id}
                  value={task.draftId ?? ''}
                  onChange={(e) => void swapSlotDraft(task.id, e.target.value)}
                >
                  <option value="">Avtomatik tanlash</option>
                  {channelDrafts.map((d) => (
                    <option key={d.id} value={d.id}>
                      Draftni almashtirish: {d.topic.slice(0, 60)}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {task.status === 'failed' && task.failureReason && (
              <div className="panel-note" data-tone="danger">{formatPublicationFailure(task.failureReason)}</div>
            )}
          </div>
          <small>{taskStatusLabels[task.status]}</small>
        </article>;
      })}
  </section>;
}
