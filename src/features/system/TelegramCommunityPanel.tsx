import { useEffect, useState } from 'react';
import { MessageCircle, BellRing, Save, Activity } from 'lucide-react';
import { Link } from 'react-router-dom';
import { apiRequest } from '../../services/apiClient';
import { BrandIcon } from '../../components/ui/BrandIcon';

type Config = {
  enabled: boolean;
  privateDM: boolean;
  secretaryMode?: boolean;
  businessConnectionId?: string | null;
  businessCanReply?: boolean;
  brandId: string | null;
};
type Message = { id: string; text: string; reply: string | null; status: string; scope: string; reason: string | null; provider: string | null; createdAt: string };
type CommunityState = { config: Config; brands: { id: string; name: string }[]; messages: Message[]; busy: boolean; currentTask: string | null; lastPollAt: string | null; lastError: string | null };
const endpoint = '/api/community/telegram';
const labels: Record<string, string> = { QUEUED: 'Navbatda', SENDING: 'Jo‘natilmoqda', SENT: 'Javob berildi', REVIEW: 'CEO e’tibori kerak', IGNORED: 'O‘tkazib yuborildi', UNKNOWN: 'Tekshirish kerak' };
export function TelegramCommunityPanel() {
  const [data, setData] = useState<CommunityState>();
  const [enabled, setEnabled] = useState(false);
  const [privateDM, setPrivateDM] = useState(false);
  const [secretaryMode, setSecretaryMode] = useState(false);
  const [brandId, setBrandId] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let first = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh() {
      try {
        const result = await apiRequest<CommunityState>(endpoint, 'GET', 15000, undefined, 'json', controller.signal);
        if (controller.signal.aborted) return;
        setData(result); setError('');
        if (first) { setEnabled(result.config.enabled); setPrivateDM(result.config.privateDM); setSecretaryMode(Boolean(result.config.secretaryMode)); setBrandId(result.config.brandId ?? ''); first = false; }
      } catch { if (!controller.signal.aborted) setError('Community server unavailable'); }
      finally { if (!controller.signal.aborted) timer = setTimeout(refresh, 5000); }
    }
    void refresh();
    return () => { controller.abort(); clearTimeout(timer); };
  }, []);
  async function save() {
    setBusy(true); setError(''); setSaved(false);
    try { await apiRequest<Config>(endpoint, 'PATCH', 60000, { enabled, privateDM, secretaryMode, brandId }); setData(await apiRequest<CommunityState>(endpoint)); setSaved(true); }
    catch (err) { setError(err instanceof Error && err.message ? err.message : 'Sozlamalar saqlanmadi.'); }
    finally { setBusy(false); }
  }
  const messages = data?.messages ?? [];
  const stats = [
    { name: 'Javob berildi', value: messages.filter(m => m.status === 'SENT').length, color: 'var(--success)' },
    { name: 'Muhim', value: messages.filter(m => ['REVIEW', 'UNKNOWN'].includes(m.status)).length, color: 'var(--warning)' },
    { name: 'Navbatda', value: messages.filter(m => ['QUEUED', 'SENDING'].includes(m.status)).length, color: 'var(--info)' },
  ];
  return <>
    <section className="settings-card">
      <div className="integration-heading"><BrandIcon brand="telegram" size={42} /><div><h3>Telegram izohlari</h3><p>Avtomatik izohlar boshqaruvchisi</p></div></div>
      <label htmlFor="community-brand">Brand</label>
      <select id="community-brand" className="settings-input" value={brandId} disabled={busy} onChange={e => { setBrandId(e.target.value); setSaved(false); }}><option value="">Brand tanlang</option>{data?.brands.map(brand => <option key={brand.id} value={brand.id}>{brand.name}</option>)}</select>
      <label className="settings-checkbox"><input type="checkbox" checked={privateDM} disabled={busy || !data} onChange={e => { setPrivateDM(e.target.checked); setSaved(false); }} />Bot faol (shaxsiy xabarlar, menyu va AI yordamchi)</label>
      <label className="settings-checkbox"><input type="checkbox" checked={secretaryMode} disabled={busy || !data} onChange={e => { setSecretaryMode(e.target.checked); setSaved(false); }} />Shaxsiy Telegram chatlar (Secretary Mode)</label>
      <small>Secretary ulanishi: {data?.config.businessConnectionId ? (data.config.businessCanReply ? 'Ulangan (javob ruxsati bor)' : 'Ulangan (javob ruxsati o‘chiq)') : 'Ulanmagan — Telegram Settings → Telegram Business → Chatbots orqali ulang'}</small>
      <label className="settings-checkbox"><input type="checkbox" checked={enabled} disabled={busy || !data} onChange={e => { setEnabled(e.target.checked); setSaved(false); }} />Discussion guruh izohlariga avtomatik javob</label>
      <div className="community-notice"><BellRing size={20} /><span>Muhim takliflar, shikoyatlar va noaniq savollar Atlas Inbox'ga yuboriladi.</span></div>
      <button type="button" className="settings-button settings-primary" disabled={!brandId || busy || !data} onClick={() => void save()}><Save size={17} />{busy ? 'Saqlanmoqda...' : 'Saqlash'}</button>
      {saved && <p role="status" className="settings-success">Sozlamalar saqlandi.</p>}{error && <p role="alert">{error}</p>}
    </section>
    <section className="settings-card"><div className="settings-toolbar"><h3>Live Community Activity</h3><Activity size={20} color="#38bdf8" /></div><small>Oxirgi 50 ta xabar bo‘yicha statistika</small>
      <div className="community-stats">{stats.map(stat => <div key={stat.name}><strong style={{ color: stat.color }}>{stat.value}</strong><span>{stat.name}</span></div>)}</div>
      <div className="settings-detail"><span>Worker</span><strong>{!data ? 'Yuklanmoqda...' : !data.config.enabled && !data.config.privateDM && !data.config.secretaryMode ? 'Disabled' : data.lastError ? 'Error' : data.currentTask ?? 'Waiting'}</strong></div>
      {data?.lastPollAt && <small>Oxirgi tekshiruv: {new Date(data.lastPollAt).toLocaleTimeString()}</small>}{data?.lastError && <p role="alert">{data.lastError}</p>}
      <Link className="settings-link" to="/inbox"><BellRing size={18} />Muhim xabarlarni ko‘rish</Link>
    </section>
    <section className="settings-card"><h3>Recent Conversations</h3>{!messages.length && <p>Hozircha xabarlar mavjud emas.</p>}
      {messages.map(message => <article className="community-message" key={message.id}><header><MessageCircle size={17} /><span data-status={message.status}>{labels[message.status] ?? message.status}</span><small>{message.scope}</small></header>
        <p>{message.text}</p>{message.reply && <div className="community-answer"><strong>Izohlar boshqaruvchisi</strong><p>{message.reply}</p></div>}{message.reason && <small>{message.reason}</small>}
        <footer>{message.provider ?? '—'} · {new Date(message.createdAt).toLocaleString()}</footer>
      </article>)}
    </section>
  </>;
}
