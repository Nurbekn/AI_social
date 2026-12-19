/* eslint react-hooks/set-state-in-effect: off -- These effects synchronize request lifecycle state and server data. */
import { useEffect, useState } from 'react';
import { apiRequest } from '../../services/apiClient';
import { providerApi } from '../../services/providerApi';
import type { BackendAgent } from '../../services/agentApi';
export type ModelSelection = { model: BackendAgent['model']; modelId: string | null };
type Option = { id: string; name: string };
type Props = { value: ModelSelection; disabled?: boolean; allowAuto?: boolean; onChange: (value: ModelSelection) => void };
export function AgentModelFields({ value, disabled, allowAuto = true, onChange }: Props) {
  const [models, setModels] = useState<Option[]>([]); const [loading, setLoading] = useState(false); const [error, setError] = useState('');
  useEffect(() => { let active = true; setModels([]); setError(''); if (value.model === 'AUTO') { setLoading(false); return () => { active = false; }; } setLoading(true);
    async function load() { try { const result = value.model === 'GPT' ? (await providerApi.models()).map(model => ({ id: model.slug, name: model.displayName || model.slug })) : await apiRequest<Option[]>('/api/providers/gemini/eligible-models'); if (active) setModels(result); } catch { if (active) setError('Provider modellari yuklanmadi.'); } finally { if (active) setLoading(false); } }
    void load(); return () => { active = false; };
  }, [value.model]);
  return <div className="model-fields"><label>AI Provider<select className="settings-input" value={value.model} disabled={disabled} onChange={event => onChange({ model: event.target.value as ModelSelection['model'], modelId: null })}>{allowAuto && <option value="AUTO">Auto — Smart routing</option>}<option value="GPT">ChatGPT</option><option value="GEMINI">Gemini</option></select></label>
    {value.model !== 'AUTO' && <label>AI Model<select className="settings-input" value={value.modelId ?? ''} disabled={disabled || loading} onChange={event => onChange({ ...value, modelId: event.target.value || null })}><option value="">Provider default</option>{value.modelId && !models.some(m => m.id === value.modelId) && <option value={value.modelId}>{value.modelId} — mavjudligi tekshirilmagan</option>}{models.map(model => <option key={model.id} value={model.id}>{model.name}</option>)}</select></label>}
    {loading && <small>Modellar yuklanmoqda...</small>}{error && <p role="alert">{error}</p>}{!loading && value.model !== 'AUTO' && models.length === 0 && <small>Tanlash uchun mavjud model topilmadi.</small>}{value.model === 'AUTO' && <small>Mavjud ruxsat va limitlar asosida provider avtomatik tanlanadi.</small>}</div>;
}
