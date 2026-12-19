import { ChevronDown } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { researchSourcesApi, updateResearchSource, type ResearchSource, type ResearchSourceInput } from '../../services/intelligenceApi';

const categories = { COMPETITOR: 'Raqobatchi', LOCAL: 'Mahalliy yangilik', INDUSTRY: 'Soha', EVERGREEN: 'Doimiy mavzu' };

const formats = { RSS: 'RSS', PAGE: 'Veb sahifa', GITHUB_RELEASES: 'GitHub relizlari' };
const statuses: Record<string, string> = {
  PROPOSED: 'Tekshirilmagan', REJECTED: 'Rad etilgan', VALIDATED: 'Tekshirilgan',
  CACHED: 'Yangilik yo‘q', COMPLETED: 'Yangilangan', FAILED: 'Xatolik', DEFERRED: 'Kutilmoqda',
};

function fields(form: HTMLFormElement) {
  const data = new FormData(form);
  return {
    name: String(data.get('name')).trim(),
    language: String(data.get('language')).trim() || undefined,
    region: String(data.get('region')).trim().toUpperCase() || undefined,
    freshnessHours: Number(data.get('freshness')),
  };
}

function SourceFields({ source, disabled }: { source?: ResearchSource; disabled: boolean }) {
  return <>
    <label>Nomi <input className="settings-input" disabled={disabled} name="name" required minLength={2} maxLength={120} defaultValue={source?.name} /></label>
    <label>Til <input className="settings-input" disabled={disabled} name="language" placeholder="uz" pattern="[a-z]{2,3}(-[A-Z]{2})?" defaultValue={source?.language ?? ''} /></label>
    <label>Hudud <input className="settings-input" disabled={disabled} name="region" placeholder="UZ" pattern="[A-Za-z]{2}" defaultValue={source?.region ?? ''} /></label>
    <label>Yangilik oynasi (soat) <input className="settings-input" disabled={disabled} name="freshness" type="number" required min={1} max={720} defaultValue={source?.freshnessHours ?? 24} /></label>
  </>;
}

export function ResearchSourceSettingsPanel() {
  const [sources, setSources] = useState<ResearchSource[]>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    researchSourcesApi.list(controller.signal).then(setSources).catch(() => {
      if (!controller.signal.aborted) setError('Manbalarni yuklab bo‘lmadi.');
    });
    return () => controller.abort();
  }, []);

  async function change(action: () => Promise<unknown>) {
    setBusy(true);
    setError('');
    try {
      await action();
      setSources(await researchSourcesApi.list());
      return true;
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Amal bajarilmadi.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  function add(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    void change(() => researchSourcesApi.add({
      ...fields(form), url: String(data.get('url')).trim(),
      category: data.get('category') as ResearchSourceInput['category'],
      adapter: data.get('adapter') as ResearchSourceInput['adapter'],
    })).then(saved => { if (saved) form.reset(); });
  }

  return <section className="settings-card">
    <h3>Tadqiqot manbalari</h3>
    {error && <p role="alert">{error}</p>}
    <form className="settings-source-form" onSubmit={add}>
      <h4>Manba qo‘shish</h4>
      <div className="settings-form-grid">
        <SourceFields disabled={busy} />
        <label className="settings-form-wide">Ochiq URL
          <input className="settings-input" disabled={busy} name="url" type="url" required maxLength={2000} placeholder="https://" />
        </label>
        <label>Tur
          <select className="settings-input" name="category" disabled={busy}>
            <option value="COMPETITOR">Raqobatchi</option><option value="LOCAL">Mahalliy yangilik</option>
          </select>
        </label>
        <label>Format
          <select className="settings-input" name="adapter" disabled={busy}>
            {Object.entries(formats).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      </div>
      <div className="settings-form-actions">
        <button type="submit" className="settings-button settings-primary" disabled={busy}>Manba qo‘shish</button>
      </div>
    </form>
    {sources?.map(source => <details className="settings-source-card" key={source.id}>
      <summary>
        <span className="settings-source-name"><strong>{source.name}</strong><small>{categories[source.category]}</small></span>
        <span className="settings-source-badge" data-enabled={source.enabled}>{source.enabled ? 'Faol' : 'O‘chiq'}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </summary>
      <div className="settings-source-body">
        <p>{source.url}</p>
        <p>{formats[source.adapter]} · {statuses[source.status] ?? source.status}</p>
        {source.error && <p role="alert">{source.error}</p>}
        <form className="settings-source-form" onSubmit={event => {
          event.preventDefault();
          const input = fields(event.currentTarget);
          void change(() => researchSourcesApi.update(source.id, {
            ...input, language: input.language ?? null, region: input.region ?? null,
          }));
        }}>
          <h4>Manba sozlamalari</h4>
          <div className="settings-form-grid"><SourceFields source={source} disabled={busy} /></div>
          <div className="settings-form-actions">
            <button type="submit" className="settings-button settings-primary" disabled={busy}>Saqlash</button>
            <button type="button" className="settings-button" disabled={busy} onClick={() => void change(() => updateResearchSource(source.id, 'validate'))}>Tekshirish</button>
            <button type="button" className="settings-button" disabled={busy || (!source.enabled && !source.validatedAt)}
              onClick={() => void change(() => updateResearchSource(source.id, source.enabled ? 'disable' : 'enable'))}>
              {source.enabled ? 'O‘chirish' : 'Yoqish'}
            </button>
          </div>
        </form>
      </div>
    </details>)}
  </section>;
}
