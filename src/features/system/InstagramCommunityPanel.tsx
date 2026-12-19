import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Save, RefreshCw, BellRing, ShieldCheck } from 'lucide-react';
import { apiRequest } from '../../services/apiClient';
import { BrandIcon } from '../../components/ui/BrandIcon';

type Config = { enabled: boolean; brandId: string | null; accountId: string | null };
type Reply = { id: string; text: string; reply: string | null; status: string; provider: string | null; reason: string | null; createdAt: string };
type CommunityState = { config: Config; brands: { id: string; name: string }[]; messages: Reply[]; busy: boolean; lastCheck: string | null; lastError: string | null };
const endpoint = '/api/community/instagram';
const labels: Record<string, string> = { QUEUED: 'Navbatda', SENDING: 'Jo‘natilmoqda', SENT: 'Javob berildi', REVIEW: 'Muhim xabar', UNKNOWN: 'Tekshirish kerak', IGNORED: 'O‘tkazib yuborildi', SKIPPED: 'Javob yuborilmadi' };
export function InstagramCommunityPanel() {
  const [data, setData] = useState<CommunityState>();
  const [enabled, setEnabled] = useState(false);
  const [brandId, setBrandId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController(); let first = true; let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const result = await apiRequest<CommunityState>(endpoint, 'GET', 15000, undefined, 'json', controller.signal);
        if (controller.signal.aborted) return;
        setData(result); setError('');
        if (first) { setEnabled(result.config.enabled); setBrandId(result.config.brandId ?? ''); first = false; }
      } catch { if (!controller.signal.aborted) setError('Community server unavailable'); }
      finally { if (!controller.signal.aborted) timer = setTimeout(refresh, 5000); }
    }
    void refresh(); return () => { controller.abort(); clearTimeout(timer); };
  }, []);
  async function save() {
    if (busy || !brandId) return;
    setBusy(true); setError('');
    try { setData(await apiRequest<CommunityState>(endpoint, 'PATCH', 120000, { enabled, brandId })); }
    catch { setError('Sozlamalarni saqlab bo‘lmadi.'); }
    finally { setBusy(false); }
  }
  async function check() {
    setBusy(true); setError('');
    try { setData(await apiRequest<CommunityState>(`${endpoint}/check`, 'POST', 600000)); }
    catch { setError('Tekshiruv natijasi olinmadi. Worker holatini kuzating.'); }
    finally { setBusy(false); }
  }
  const messages = data?.messages ?? [];
  const stats = [
    { name: 'Javoblar', count: messages.filter(m => m.status === 'SENT').length, color: 'var(--success)' },
    { name: 'Muhim', count: messages.filter(m => ['REVIEW', 'UNKNOWN'].includes(m.status)).length, color: 'var(--warning)' },
    { name: 'Navbatda', count: messages.filter(m => ['QUEUED', 'SENDING'].includes(m.status)).length, color: 'var(--info)' },
  ];
  return <>
    <section className="settings-card">
      <div className="integration-heading"><BrandIcon brand="instagram" size={42} /><div><h3>Instagram izohlari</h3><p>Avtomatik izohlar boshqaruvchisi</p></div></div>
      <label htmlFor="instagram-community-brand">Brand</label>
      <select id="instagram-community-brand" className="settings-input" value={brandId} disabled={busy} onChange={e => setBrandId(e.target.value)}><option value="">Brand tanlang</option>{data?.brands.map(brand => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select>
      <label className="settings-checkbox"><input type="checkbox" checked={enabled} disabled={!data || busy} onChange={e => setEnabled(e.target.checked)} />Izohlarga avtomatik javob</label>
      <div className="community-notice"><ShieldCheck size={20} /><span>Ommaviy izohlar faol bo‘lishi mumkin. Pullik DM jo‘natish bloklangan.</span></div>
      <button type="button" className="settings-button settings-primary" disabled={busy || !brandId || !data} onClick={() => void save()}><Save size={17} />Saqlash</button>
      {error && <p role="alert">{error}</p>}
    </section>
    <section className="settings-card"><div className="settings-toolbar"><h3>Community Activity</h3><button type="button" className="settings-button" disabled={busy || data?.busy || !data?.config.enabled} onClick={() => void check()}><RefreshCw size={17} />Hozir tekshirish</button></div>
      <small>Oxirgi 50 ta yozuv</small><div className="community-stats">{stats.map(item => <div key={item.name}><strong style={{ color: item.color }}>{item.count}</strong><span>{item.name}</span></div>)}</div>
      <div className="settings-detail"><span>Worker</span><strong>{!data ? 'Yuklanmoqda...' : !data.config.enabled ? 'Disabled' : data.busy ? 'Working' : data.lastError ? 'Error' : 'Waiting'}</strong></div>
      {data?.lastCheck && <small>Oxirgi tekshiruv: {new Date(data.lastCheck).toLocaleString()}</small>}{data?.lastError && <p role="alert">{data.lastError}</p>}
      <Link className="settings-link" to="/inbox"><BellRing size={18} />Muhim xabarlar</Link>
    </section>
    <section className="settings-card"><h3>Recent Comments</h3>{!messages.length && <p>Hozircha izohlar mavjud emas.</p>}
      {messages.map(message => <article key={message.id} className="community-message"><header><span data-status={message.status}>{labels[message.status] ?? message.status}</span></header><p>{message.text}</p>
        {message.reply && <div className="community-answer"><strong>Izohlar boshqaruvchisi</strong><p>{message.reply}</p></div>}{message.reason && <small>{message.reason}</small>}
        <footer>{message.provider ?? '—'} · {new Date(message.createdAt).toLocaleString()}</footer>
      </article>)}
    </section>
  </>;
}
