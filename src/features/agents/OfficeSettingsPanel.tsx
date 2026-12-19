import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { officeApi, type OfficeSettings } from '../../services/officeApi';
import { Card } from '../../components/ui/Card';
import { Button } from '../../components/ui/Button';

const defaults: OfficeSettings = {
  mode: 'COPILOT', paused: false, reserveTarget: 0, freshnessDays: 7,
  dailyPostLimit: 2, channel: 'telegram', language: 'en', dailyWorkflowBudget: 1, revision: 0,
};
const numbers = [
  ['reserveTarget', 'Zaxiradagi qoralamalar', 0, 20],
  ['freshnessDays', 'Yangilik muddati (kun)', 1, 30],
  ['dailyPostLimit', 'Kunlik nashr limiti', 1, 10],
  ['dailyWorkflowBudget', 'Kunlik workflow budjeti (Setup jadvali hisobga olinadi)', 0, 20],
] as const;

export function OfficeSettingsPanel() {
  const [brands, setBrands] = useState<Awaited<ReturnType<typeof officeApi.brands>>>([]);
  const [selection, setSelection] = useState('');
  const [settings, setSettings] = useState(defaults);
  const [reserve, setReserve] = useState<Awaited<ReturnType<typeof officeApi.reserve>>>();
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    officeApi.brands().then((items) => { if (active) setBrands(items); })
      .catch(() => { if (active) setNotice('Brend sozlamalarini yuklab bo‘lmadi.'); });
    return () => { active = false; };
  }, []);

  function select(id: string) {
    setSelection(id);
    setReserve(undefined);
    setNotice('');
    const brand = brands.find((item) => item.id === id);
    if (brand?.office) {
      const { brandId, ...current } = brand.office;
      if (brandId === id) setSettings(current);
    } else {
      setSettings({ ...defaults, language: brand?.language === 'uz' ? 'uz' : 'en' });
    }
  }

  async function save() {
    setBusy(true);
    setNotice('');
    try {
      const response = await officeApi.configure(selection, settings);
      const saved: OfficeSettings = {
        mode: response.mode, paused: response.paused, reserveTarget: response.reserveTarget,
        freshnessDays: response.freshnessDays, dailyPostLimit: response.dailyPostLimit,
        channel: response.channel, language: response.language, dailyWorkflowBudget: response.dailyWorkflowBudget,
        revision: response.revision,
      };
      saved.preferredFormats = response.preferredFormats;
      saved.priorityTopics = response.priorityTopics;
      saved.preferEvergreen = response.preferEvergreen;
      setSettings(saved);
      setBrands((items) => items.map((item) => item.id === selection ? { ...item, office: { ...saved, brandId: selection } } : item));
      setNotice('Brend sozlamalari saqlandi.');
    } catch { setNotice('Sozlamalarni saqlab bo‘lmadi. Versiyani tekshirish uchun sahifani yangilang.'); }
    finally { setBusy(false); }
  }

  async function loadReserve() {
    setBusy(true);
    try { setReserve(await officeApi.reserve(selection)); }
    catch { setNotice('Zaxirani yuklab bo‘lmadi.'); }
    finally { setBusy(false); }
  }

  return <Card>
    <details>
      <summary>Brend ish rejimi va kontent zaxirasi</summary>
      <form className="office-settings" onSubmit={(event) => { event.preventDefault(); void save(); }}>
        <label>Brend<select value={selection} onChange={(event) => select(event.target.value)} disabled={busy}>
          <option value="">Brendni tanlang</option>
          {brands.map(({ id, name }) => <option key={id} value={id}>{name}</option>)}
        </select></label>
        {selection && <>
          <label>Rejim<select value={settings.mode} onChange={(event) => setSettings({ ...settings, mode: event.target.value as OfficeSettings['mode'] })}>
            <option value="COPILOT">Copilot</option><option value="AUTONOMOUS">Autonomous</option>
          </select></label>
          <label><input type="checkbox" checked={settings.paused} onChange={(event) => setSettings({ ...settings, paused: event.target.checked })} /> Brendning avtomatik ishlarini pauza qilish</label>
          {numbers.map(([field, label, min, max]) => <label key={field}>{label}<input required type="number" min={min} max={max} value={settings[field]} onChange={(event) => setSettings({ ...settings, [field]: event.target.valueAsNumber })} /></label>)}
          <label>Zaxira platformasi<select value={settings.channel} onChange={(event) => setSettings({ ...settings, channel: event.target.value as OfficeSettings['channel'] })}>
            <option value="telegram">Telegram</option><option value="instagram">Instagram</option>
          </select></label>
          <label>Til<select value={settings.language} onChange={(event) => setSettings({ ...settings, language: event.target.value as OfficeSettings['language'] })}>
            <option value="uz">O‘zbekcha</option><option value="en">English</option>
          </select></label>
          <label>Afzal formatlar<input key={selection + '-formats'} defaultValue={settings.preferredFormats?.join(', ')} onChange={(event) => setSettings({ ...settings, preferredFormats: event.target.value.split(',').map((value) => value.trim()) })} /></label>
          <label>Ustuvor mavzular<input key={selection + '-topics'} defaultValue={settings.priorityTopics?.join(', ')} onChange={(event) => setSettings({ ...settings, priorityTopics: event.target.value.split(',').map((value) => value.trim()) })} /></label>
          <label><input type="checkbox" checked={settings.preferEvergreen ?? false} onChange={(event) => setSettings({ ...settings, preferEvergreen: event.target.checked })} /> Uzoq muddat dolzarb imkoniyatlarga ustuvorlik berish</label>
          <Button type="submit" disabled={busy}>Saqlash</Button>
          <Button type="button" variant="secondary" disabled={busy} onClick={() => void loadReserve()}>Zaxirani ko‘rish</Button>
        </>}
      </form>
      {notice && <p role="status">{notice}</p>}
      {reserve && <div>
        <p>{reserve.drafts.length} ta qoralama · {reserve.opportunities.length} ta ko‘rib chiqilgan imkoniyat</p>
        <ul>{reserve.drafts.map(({ id, topic }) => <li key={id}><Link to={`/studio?draft=${id}`}>{topic}</Link></li>)}</ul>
      </div>}
    </details>
  </Card>;
}
