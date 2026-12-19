import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Bot, Handshake, Save, RefreshCw, AlertTriangle, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../../services/apiClient';
import { EmergencyStop } from './EmergencyStop';

type Mode = 'COPILOT' | 'AUTONOMOUS';
type Policy = { mode: Mode; dailyPostLimit: number; autoPublish: boolean; emergencyStop: boolean; revision: number };
type Capabilities = { schedulerEnabled: boolean; autonomousEnabled: boolean; telegramEnabled: boolean; instagramEnabled: boolean };
type Diagnostics = {
  checkedAt: string;
  blockers: string[];
  env: Record<string, boolean>;
  nextSlots: Array<{ platform: string; clock: string; scheduledAt: string; status: string }>;
  readyDrafts: {
    telegram: { eligible: number; totalUnpublished: number };
    instagram: { eligible: number; totalUnpublished: number };
  };
};

export function AutomationSettings() {
  const [policy, setPolicy] = useState<Policy>();
  const [capabilities, setCapabilities] = useState<Capabilities>();
  const [diagnostics, setDiagnostics] = useState<Diagnostics>();
  const [mode, setMode] = useState<Mode>('COPILOT');
  const [limit, setLimit] = useState(3);
  const [autoPublish, setAutoPublish] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      setBusy(true); setError(''); setSaved(false);
      try {
        const [current, caps, diag] = await Promise.all([
          apiRequest<Policy>('/api/publishing/policy', 'GET', 15000, undefined, 'json', controller.signal),
          apiRequest<Capabilities>('/api/publishing/capabilities', 'GET', 15000, undefined, 'json', controller.signal),
          apiRequest<Diagnostics>('/api/publishing/diagnostics', 'GET', 15000, undefined, 'json', controller.signal).catch(() => undefined),
        ]);
        if (controller.signal.aborted) return;
        setPolicy(current); setCapabilities(caps); setDiagnostics(diag); setMode(current.mode); setLimit(current.dailyPostLimit); setAutoPublish(current.autoPublish);
      } catch {
        if (!controller.signal.aborted) { setPolicy(undefined); setCapabilities(undefined); setError('Sozlamalarni yuklab bo‘lmadi.'); }
      } finally { if (!controller.signal.aborted) setBusy(false); }
    }
    void load();
    return () => controller.abort();
  }, [revision]);

  function changeMode(value: Mode) { setMode(value); setSaved(false); if (value === 'COPILOT') setAutoPublish(false); }
  async function save() {
    if (!policy || busy) return;
    const publish = mode === 'AUTONOMOUS' && autoPublish;
    if (publish && (!capabilities?.autonomousEnabled || policy.emergencyStop)) return;
    if (publish && !policy.autoPublish && !window.confirm('Avtomatik nashrni yoqishni tasdiqlaysizmi?')) return;
    setBusy(true); setSaved(false); setError('');
    try {
      const result = await apiRequest<Policy>('/api/publishing/policy', 'PATCH', 15000, { mode, dailyPostLimit: limit, autoPublish: publish, expectedRevision: policy.revision });
      const diag = await apiRequest<Diagnostics>('/api/publishing/diagnostics').catch(() => undefined);
      setPolicy(result); setDiagnostics(diag); setMode(result.mode); setLimit(result.dailyPostLimit); setAutoPublish(result.autoPublish); setSaved(true);
    } catch { setError('Saqlanmadi. Joriy siyosatni qayta yuklang.'); }
    finally { setBusy(false); }
  }
  const canAutoPublish = mode === 'AUTONOMOUS' && capabilities?.autonomousEnabled === true && policy?.emergencyStop === false;
  return <>
    <section className="settings-card"><div className="settings-toolbar"><h3>Ish rejimi</h3><button type="button" className="settings-button" aria-label="Sozlamalarni yangilash" disabled={busy} onClick={() => setRevision(value => value + 1)}><RefreshCw size={16} /></button></div>
      {error && <p role="alert">{error}</p>}
      {policy && <>
        <button type="button" className="mode-option" data-selected={mode === 'COPILOT'} aria-pressed={mode === 'COPILOT'} disabled={busy} onClick={() => changeMode('COPILOT')}><Handshake size={28} color="#38bdf8" /><div><strong>Copilot</strong><p>Nashrni o‘zingiz boshqarasiz.</p></div></button>
        <button type="button" className="mode-option" data-selected={mode === 'AUTONOMOUS'} aria-pressed={mode === 'AUTONOMOUS'} disabled={busy} onClick={() => changeMode('AUTONOMOUS')}><Bot size={28} color="#a78bfa" /><div><strong>Autonomous</strong><p>Ruxsat etilgan avtomatik ishlar.</p></div></button>
        <div className="settings-detail"><label htmlFor="daily-limit">Kunlik post limiti</label><strong>{limit} ta</strong></div>
        <input id="daily-limit" type="range" min={1} max={10} value={limit} disabled={busy} onChange={event => { setLimit(Number(event.target.value)); setSaved(false); }} />
        <label className="settings-checkbox"><input type="checkbox" checked={autoPublish} disabled={busy || !canAutoPublish} onChange={event => { setAutoPublish(event.target.checked); setSaved(false); }} />Avtomatik post joylash</label>
        {!canAutoPublish && <small>Avtomatik nashr uchun Autonomous rejimi va backend ruxsati kerak. Emergency Stop faol bo‘lmasligi kerak.</small>}
        <button type="button" className="settings-button settings-primary" disabled={busy || (autoPublish && !canAutoPublish)} onClick={() => void save()}><Save size={17} />{busy ? 'Saqlanmoqda...' : 'Saqlash'}</button>
        {saved && <p role="status" className="settings-success">Sozlamalar saqlandi.</p>}
      </>}
      {!policy && busy && <p>Yuklanmoqda...</p>}
    </section>
    <section className="settings-card"><h3>Background Automation</h3><div className="settings-detail"><span>Scheduler</span><strong>{!capabilities ? '—' : capabilities.schedulerEnabled ? 'Yoqilgan' : 'O‘chiq'}</strong></div>
      {diagnostics && <>
        <div className="settings-detail"><span>Auto-publish status</span><strong>{diagnostics.blockers.length === 0 ? <><CheckCircle2 size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />Tayyor</> : <><AlertTriangle size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />{diagnostics.blockers.length} ta cheklov</>}</strong></div>
        {diagnostics.blockers.length > 0 && <ul style={{ margin: '6px 0', paddingLeft: 18, fontSize: 13 }}>{diagnostics.blockers.map(item => <li key={item}>{item}</li>)}</ul>}
        <div className="settings-detail"><span>Telegram tayyor draftlar</span><strong>{diagnostics.readyDrafts.telegram.eligible} / {diagnostics.readyDrafts.telegram.totalUnpublished}</strong></div>
        <div className="settings-detail"><span>Instagram tayyor draftlar</span><strong>{diagnostics.readyDrafts.instagram.eligible} / {diagnostics.readyDrafts.instagram.totalUnpublished}</strong></div>
        {diagnostics.nextSlots.slice(0, 4).map(slot => (
          <div className="settings-detail" key={`${slot.platform}:${slot.scheduledAt}`}>
            <span>{slot.platform} · {slot.clock}</span><strong>{slot.status}</strong>
          </div>
        ))}
      </>}
      <Link className="settings-link" to="/automation">Avtomatik ishlarni boshqarish</Link><Link className="settings-link" to="/planner">Nashrlar va vazifalar jadvali</Link></section>
    <EmergencyStop />
  </>;
}
