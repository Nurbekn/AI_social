import { useEffect, useState } from 'react';
import { Plus, Save, Trash2, ChevronUp, ChevronDown, Terminal, Smartphone } from 'lucide-react';
import { apiRequest } from '../../services/apiClient';
import { BrandIcon } from '../../components/ui/BrandIcon';
import { useActiveBrand } from '../../hooks/useActiveBrand';

const actions = [
  { action: 'ai', label: '🤖 AI bilan suhbat' }, { action: 'latest', label: '📰 So‘nggi postlar' },
  { action: 'trends', label: '🔥 Trendlar' }, { action: 'coding', label: '💻 Dasturlash' },
  { action: 'resources', label: '📚 Resurslar' }, { action: 'suggestion', label: '💡 Taklif' },
  { action: 'partner', label: '🤝 Hamkorlik' }, { action: 'channel', label: '📢 Kanalimiz' },
  { action: 'about', label: 'ℹ️ Bot haqida' },
];
type Config = { welcomeText: string; menu: { action: string; label: string }[]; trendsText: string; resourcesText: string };
const endpoint = '/api/community/telegram/bot';
export function TelegramBotBuilder() {
  const { brandName } = useActiveBrand();
  const [config, setConfig] = useState<Config>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    apiRequest<Config>(endpoint, 'GET', 15000, undefined, 'json', controller.signal)
      .then(data => { if (!controller.signal.aborted) setConfig(data); })
      .catch(() => { if (!controller.signal.aborted) setError('Bot sozlamalarini yuklab bo‘lmadi.'); });
    return () => controller.abort();
  }, []);
  function update(data: Partial<Config>) { setConfig(old => old ? { ...old, ...data } : old); setSuccess(''); }
  function move(index: number, direction: number) {
    if (!config) return;
    const menu = [...config.menu]; const target = index + direction;
    if (target < 0 || target >= menu.length) return;
    [menu[index], menu[target]] = [menu[target], menu[index]]; update({ menu });
  }
  function add() {
    if (!config) return;
    const item = actions.find(action => !config.menu.some(button => button.action === action.action));
    if (item) update({ menu: [...config.menu, { ...item }] });
  }
  async function save() {
    if (!config || busy) return;
    setBusy(true); setError(''); setSuccess('');
    try { setConfig(await apiRequest<Config>(endpoint, 'PATCH', 30000, config)); setSuccess('Bot menyusi saqlandi.'); }
    catch { setError('Menyuni saqlab bo‘lmadi.'); }
    finally { setBusy(false); }
  }
  async function registerCommands() {
    setBusy(true); setError(''); setSuccess('');
    try { const result = await apiRequest<boolean>(`${endpoint}/commands`, 'POST'); if (!result) throw new Error(); setSuccess('Telegram buyruqlari yangilandi.'); }
    catch { setError('Telegram buyruqlarini yangilab bo‘lmadi.'); }
    finally { setBusy(false); }
  }
  if (!config) return <section className="settings-card">{error || 'Yuklanmoqda...'}</section>;
  return <div className="bot-builder">
    <section className="settings-card">
      <div className="integration-heading"><BrandIcon brand="telegram" size={42} /><div><h3>Bot Builder</h3><p>Telegram bot menyusini boshqaring.</p></div></div>
      <label htmlFor="bot-welcome">Welcome message</label>
      <textarea id="bot-welcome" className="settings-input" rows={5} maxLength={1500} value={config.welcomeText} onChange={e => update({ welcomeText: e.target.value })} />
      <h3>Menu buttons</h3>
      {config.menu.map((item, index) => <div className="bot-menu-editor" key={item.action}>
        <input className="settings-input" maxLength={50} value={item.label} aria-label="Tugma nomi" onChange={e => update({ menu: config.menu.map((button, i) => i === index ? { ...button, label: e.target.value } : button) })} />
        <button type="button" title="Yuqoriga" disabled={index === 0} onClick={() => move(index, -1)}><ChevronUp size={17} /></button>
        <button type="button" title="Pastga" disabled={index === config.menu.length - 1} onClick={() => move(index, 1)}><ChevronDown size={17} /></button>
        <button type="button" title="O‘chirish" disabled={config.menu.length === 1} onClick={() => update({ menu: config.menu.filter((_, i) => i !== index) })}><Trash2 size={17} color="var(--danger)" /></button>
      </div>)}
      <button type="button" className="settings-button" disabled={config.menu.length >= actions.length} onClick={add}><Plus size={18} />Tugma qo‘shish</button>
      <label htmlFor="bot-trends">Ommaviy trendlar matni</label><textarea id="bot-trends" className="settings-input" rows={4} maxLength={3000} value={config.trendsText} onChange={e => update({ trendsText: e.target.value })} />
      <label htmlFor="bot-resources">Foydali resurslar va havolalar</label><textarea id="bot-resources" className="settings-input" rows={4} maxLength={3000} value={config.resourcesText} onChange={e => update({ resourcesText: e.target.value })} />
      <button type="button" className="settings-button settings-primary" disabled={busy} onClick={() => void save()}><Save size={18} />{busy ? 'Saqlanmoqda...' : 'Menyuni saqlash'}</button>
      <button type="button" className="settings-button" disabled={busy} onClick={() => void registerCommands()}><Terminal size={18} />Telegram buyruqlarini yangilash</button>
      {error && <p role="alert">{error}</p>}{success && <p role="status" className="settings-success">{success}</p>}
    </section>
    <section className="settings-card bot-preview-panel"><div className="settings-toolbar"><h3>Live Preview</h3><Smartphone color="#229ed9" size={22} /></div>
      <div className="telegram-preview"><header><BrandIcon brand="telegram" size={36} /><div><strong>{brandName} AI</strong><small>bot</small></div></header>
        <div className="telegram-preview-body"><div className="telegram-bubble">{config.welcomeText}</div><div className="telegram-preview-keyboard">{config.menu.map(item => <div key={item.action}>{item.label}</div>)}</div></div>
      </div>
    </section>
  </div>;
}
