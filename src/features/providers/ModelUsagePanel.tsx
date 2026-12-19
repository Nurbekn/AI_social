/* eslint react-hooks/set-state-in-effect: off -- These effects synchronize request lifecycle state and server data. */
import { useEffect, useState } from 'react';
import { Gauge, RefreshCw } from 'lucide-react';
import { apiRequest } from '../../services/apiClient';
import { InlineError } from '../../components/common/InlineError';

type Limit = { rpm: number; tpm: number; rpd: number };
type Usage = { model: string; limits: Limit; budget: Limit; used: Limit; remaining: Limit; cooldownUntil: string | null; source: string; textEligible: boolean | null };
const labels: Record<string, string> = { gemma31:'Gemma 4 31B',gemma26:'Gemma 4 26B',flash31:'Gemini 3.1 Flash Lite',flash35:'Gemini 3.5 Flash Lite',flash36:'Gemini 3.6 Flash',flash38:'Gemini 3.8 Flash',hydrogen:'Gemini 4 Hydrogen',flash3:'Gemini 3 Flash',flash25:'Gemini 2.5 Flash Lite',decision2:'Gemini Decision 2',decision1:'Gemini Decision 1',embedding2:'Gemini Embedding 2',embedding1:'Gemini Embedding 1',transcribe1:'Gemini Transcribe 1',transcribe35:'Gemini 3.5 Transcribe',tts38:'Gemini 3.8 Flash TTS',tts38lite:'Gemini 3.8 Flash Lite TTS',tts31:'Gemini 3.1 Flash TTS',tts25:'Gemini 2.5 Flash TTS' };
export function ModelUsagePanel() {
 const [rows,setRows]=useState<Usage[]>(); const [loading,setLoading]=useState(true); const [error,setError]=useState(''); const [search,setSearch]=useState(''); const [revision,setRevision]=useState(0); const [updatedAt,setUpdatedAt]=useState(''); const [now,setNow]=useState(0);
 useEffect(()=>{const c=new AbortController();setLoading(true);setError('');setRows(undefined);apiRequest<Usage[]>('/api/providers/gemini/usage','GET',30000,undefined,'json',c.signal).then(data=>{if(!c.signal.aborted){setRows(data);setUpdatedAt(new Date().toLocaleTimeString());setNow(Date.now());}}).catch(()=>{if(!c.signal.aborted)setError('Limit ma’lumotlari yuklanmadi.');}).finally(()=>{if(!c.signal.aborted)setLoading(false);});return()=>c.abort();},[revision]);
 const filtered=(rows??[]).filter(x=>x.textEligible !== false && (labels[x.model]??x.model).toLowerCase().includes(search.trim().toLowerCase()));
 return <section className="ai-control-panel"><header className="ai-panel-heading"><Gauge size={26} color="#38bdf8"/><div><h2>Kunlik limitlar</h2><p>Gemini modellari bo‘yicha ishlatilgan va qolgan so‘rovlar</p></div><button type="button" disabled={loading} aria-label="Yangilash" onClick={()=>setRevision(v=>v+1)}><RefreshCw size={17}/></button></header>
 <div className="ai-budget-summary">
  <div><small>Gemini API budjeti</small><strong>100%</strong></div>
  <div><small>GPT shaxsiy zaxira maqsadi</small><strong>50%</strong></div>
  <div><small>Avtomatik pullik API</small><strong>O‘chiq</strong></div>
</div><p className="ai-muted">Gemini hisobi AI OS yuborgan so‘rovlarga asoslanadi. ChatGPT hisobidagi kunlik limit va qoldiq AI OS’da mavjud emas.</p>
 <input className="ai-model-search" placeholder="Modelni qidirish..." value={search} onChange={e=>setSearch(e.target.value)}/>{loading&&<p role="status">Limit ma’lumotlari yuklanmoqda...</p>}<InlineError message={error}/>
 {rows&&<div className="ai-usage-list">{filtered.map(row=>{const percent=row.budget.rpd?Math.min(100,row.used.rpd/row.budget.rpd*100):0;const cooling=!!row.cooldownUntil&&Date.parse(row.cooldownUntil)>now;return <article className="ai-usage-card" key={row.model}><header><strong>{labels[row.model]??row.model}</strong><small>{row.textEligible === null?'Model katalogi vaqtincha mavjud emas':cooling?'Vaqtincha kutmoqda':row.remaining.rpd===0?'Lokal budjet tugagan':'Lokal budjet mavjud'}</small></header><div className="ai-usage-progress"><span style={{width:`${percent}%`}} data-warning={percent>=80}/></div><div className="ai-daily-usage"><span><strong>{row.used.rpd.toLocaleString()}</strong>{' / '}{row.budget.rpd.toLocaleString()}</span><span data-exhausted={row.remaining.rpd === 0}>{row.remaining.rpd.toLocaleString()} ta qolgan</span></div></article>;})}{!filtered.length&&<p>Model topilmadi.</p>}<small>Yangilangan vaqt: {updatedAt}</small></div>}
 <a href="https://aistudio.google.com/rate-limit" target="_blank" rel="noopener noreferrer">Google AI Studio’da limitlarni ko‘rish</a></section>;
}
