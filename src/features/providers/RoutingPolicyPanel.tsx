/* eslint react-hooks/set-state-in-effect: off -- These effects synchronize request lifecycle state and server data. */
import { useEffect, useState } from 'react';
import { Workflow, RefreshCw, ShieldCheck, Save, ChevronDown } from 'lucide-react';
import { apiRequest } from '../../services/apiClient';
import { BrandIcon } from '../../components/ui/BrandIcon';
import { InlineError } from '../../components/common/InlineError';

type Route = {
  task: string; label: string; plannedModels: string[];
  googleOptions: { id: string; name: string }[];
  gptOptions: { slug: string; displayName: string }[];
  geminiModelId: string | null; gptModelId: string | null;
  effectiveGoogleOrder: string[]; effectiveGptOrder: string[];
};
type Strategy = { googleVerified: boolean; googleCatalogAvailable: boolean; gptCatalogAvailable: boolean; tasks: Route[] };
const base = '/api/providers/routing/tasks';

function RouteCard({ route, onSaved }: { route: Route; onSaved: () => void }) {
  const [gemini, setGemini] = useState(route.geminiModelId ?? '');
  const [gpt, setGpt] = useState(route.gptModelId ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const changed = gemini !== (route.geminiModelId ?? '') || gpt !== (route.gptModelId ?? '');
  async function save() {
    if (busy || !changed) return;
    setBusy(true); setError('');
    try {
      await apiRequest(`${base}/${route.task}`, 'PATCH', 30000, { geminiModelId: gemini || null, gptModelId: gpt || null });
      onSaved();
    } catch (e) { setError(e instanceof Error ? e.message : 'Sozlama saqlanmadi'); }
    finally { setBusy(false); }
  }
  return <article className="ai-route-card">
    <header><div><h3>{route.label}</h3><p>Standart: {route.plannedModels[0]}</p></div>{changed && <small>Saqlanmagan</small>}</header>
    <label><span className="ai-provider-label"><BrandIcon brand="gemini" size={22}/> Asosiy model</span>
      <select value={gemini} disabled={busy} onChange={e => setGemini(e.target.value)}>
        <option value="">Smart Auto</option>
        {gemini && !route.googleOptions.some(x => x.id === gemini) && <option value={gemini} disabled>Mavjud emas: {gemini}</option>}
        {route.googleOptions.map(x => <option key={x.id} value={x.id}>{x.name}</option>)}
      </select>
    </label>
    <label><span className="ai-provider-label"><BrandIcon brand="chatgpt" size={22}/> GPT zaxirasi</span>
      <select value={gpt} disabled={busy} onChange={e => setGpt(e.target.value)}>
        <option value="">Smart Auto</option>
        {gpt && !route.gptOptions.some(x => x.slug === gpt) && <option value={gpt} disabled>Mavjud emas: {gpt}</option>}
        {route.gptOptions.map(x => <option key={x.slug} value={x.slug}>{x.displayName}</option>)}
      </select>
    </label>
    <details className="ai-route-details"><summary>Model ustuvorligi <ChevronDown size={16}/></summary>
      <small>Standart Google taqsimoti</small>{route.plannedModels.map((x, i) => <div className="ai-route-order" key={x}><span>{i + 1}</span>{x}</div>)}
      <small>Hozir ruxsat etilgan Google tartibi</small>{route.effectiveGoogleOrder.length ? route.effectiveGoogleOrder.map(x => <div key={x}>{x}</div>) : <p>Ruxsatli model aniqlanmadi.</p>}
      <small>Hozir ro‘yxatda mavjud GPT tartibi</small>{route.effectiveGptOrder.length ? route.effectiveGptOrder.map(x => <div key={x}>{x}</div>) : <p>Ruxsatli GPT modeli aniqlanmadi.</p>}
    </details>
    <InlineError message={error}/>
    {changed && <div className="ai-route-actions"><button type="button" disabled={busy} onClick={() => {setGemini(route.geminiModelId ?? ''); setGpt(route.gptModelId ?? '');}}>Bekor qilish</button><button type="button" className="ai-primary-button" disabled={busy} onClick={() => void save()}><Save size={15}/>{busy ? 'Saqlanmoqda...' : 'Saqlash'}</button></div>}
  </article>;
}

export function RoutingPolicyPanel() {
  const [data, setData] = useState<Strategy>(); const [loading, setLoading] = useState(true); const [error, setError] = useState(''); const [revision, setRevision] = useState(0);
  function refresh() { setRevision(v => v + 1); }
  useEffect(() => {
    const controller = new AbortController(); setLoading(true); setError(''); setData(undefined);
    apiRequest<Strategy>(base, 'GET', 30000, undefined, 'json', controller.signal).then(v => {if (!controller.signal.aborted) setData(v);}).catch(() => {if (!controller.signal.aborted) setError('Model sozlamalari yuklanmadi.');}).finally(() => {if (!controller.signal.aborted) setLoading(false);});
    return () => controller.abort();
  }, [revision]);
  return <section className="ai-control-panel">
    <header className="ai-panel-heading"><Workflow size={26} color="#a78bfa"/><div><h2>Task Routing</h2><p>Har bir vazifa uchun mos AI modeli</p></div><button type="button" disabled={loading} aria-label="Yangilash" onClick={refresh}><RefreshCw size={17}/></button></header>
    {loading && <p role="status">Modellar tekshirilmoqda...</p>}
    <InlineError message={error} onRetry={refresh}/>
    {data && <>
      {!data.googleVerified && <p className="ai-warning">Gemini bepul API konfiguratsiyasi tasdiqlanmagan.</p>}
      {!data.googleCatalogAvailable && <p className="ai-warning">Gemini model ro‘yxatini olib bo‘lmadi.</p>}
      {!data.gptCatalogAvailable && <p className="ai-warning">ChatGPT model ro‘yxatini olib bo‘lmadi. Ulanish yoki bandlik holatini tekshiring.</p>}
      <div className="ai-route-grid">{data.tasks.map(route => <RouteCard key={`${route.task}-${revision}`} route={route} onSaved={refresh}/>)}</div>
    </>}
    <div className="ai-protection"><ShieldCheck size={23}/><div><strong>Resource Protection</strong><p>Gemini → GPT. Antigravity hali faol emas.</p><p>Astra va pullik fallback taqiqlangan.</p></div></div>
  </section>;
}
