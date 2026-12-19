import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Orbit, RefreshCw } from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { useOwnerSession } from '../../services/apiClient';
import { getSystemStatus, setOfficePause } from '../../services/systemApi';
import { useAtlasDraftStore } from '../atlas/useAtlasDraftStore';
import { EmergencyStop } from './EmergencyStop';
import { WebStatusPanel } from './WebStatusPanel';
import { ProvidersPanel } from '../providers/ProvidersPanel';
import './system.css';

type Status = Awaited<ReturnType<typeof getSystemStatus>>;
export function AutomationPage() { return <SystemPage automation />; }
export { SettingsCenter as SettingsPage } from './SettingsCenter';

function SystemPage({ automation = false }: { automation?: boolean }) {
  const navigate = useNavigate();
  const authorized = useOwnerSession();
  const [status, setStatus] = useState<Status>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const newConversation = useAtlasDraftStore(state => state.newConversation);
  const appendPrompt = useAtlasDraftStore(state => state.appendPrompt);

  useEffect(() => {
    if (!authorized || !automation) return;
    const controller = new AbortController();
    async function refresh() {
      try {
        const current = await getSystemStatus(controller.signal);
        if (!controller.signal.aborted) { setStatus(current); setError(''); }
      } catch (error) {
        if (!controller.signal.aborted) setError(error instanceof Error ? error.message : 'Tizim holati mavjud emas');
      }
    }
    void refresh();
    return () => controller.abort();
  }, [authorized, automation, revision]);

  async function changePause(paused: boolean) {
    setBusy(true);
    try {
      const result = await setOfficePause(paused);
      setStatus(current => current && { ...current, ...result });
    } catch {
      setError('Avtomatik ish holatini o‘zgartirib bo‘lmadi. Holatni yangilang.');
    } finally { setBusy(false); }
  }

  return <section className="system-page">
    <header className="system-header">
      <h1>{automation ? 'Avtomatlashtirish' : 'Sozlamalar'}</h1>
      <div className="system-actions">
        {automation && <Button variant="secondary" disabled={!authorized}
          onClick={() => setRevision(current => current + 1)} aria-label="Tizim holatini yangilash"><RefreshCw size={17} /></Button>}
        <Button onClick={() => { newConversation(); appendPrompt('show system status'); navigate('/'); }}><Orbit size={18} />Atlas bilan boshqarish</Button>
      </div>
    </header>
    <EmergencyStop />
    {!automation && <WebStatusPanel />}
    {automation ? <Card className="system-panel">
      {!authorized ? <Link to="/settings">Sozlamalarda backendni oching</Link> : error ? <p role="alert">{error}</p>
        : status ? <>
          <h2>Ish rejimi</h2>
          <dl>
            <dt>Mode</dt><dd>{status.mode}</dd>
            <dt>Scheduler</dt><dd>{status.schedulerEnabled ? 'Yoqilgan' : 'O‘chiq'}</dd>
            <dt>Avtomatik ishlar</dt><dd>{status.officePaused ? 'Pauzada' : 'Ruxsat berilgan'}</dd>
            <dt>Avtomatik nashr</dt><dd>{status.autoPublish && status.autonomousEnabled && !status.emergencyStop ? 'Yoqilgan' : 'O‘chiq'}</dd>
            <dt>Telegram nashri</dt><dd>{status.telegramEnabled ? 'Ruxsat berilgan' : 'O‘chiq'}</dd>
            <dt>Instagram nashri</dt><dd>{status.instagramEnabled ? 'Ruxsat berilgan' : 'O‘chiq'}</dd>
          </dl>
          <Button variant="secondary" disabled={busy} onClick={() => void changePause(!status.officePaused)}>
            {status.officePaused ? 'Avtomatik ishlarni tiklash' : 'Avtomatik ishlarni pauza qilish'}
          </Button>
          <Link to="/planner">Planner</Link>
        </> : <p role="status">Tizim holati tekshirilmoqda…</p>}
    </Card> : <ProvidersPanel />}
  </section>;
}
