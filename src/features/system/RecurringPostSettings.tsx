/* eslint react-hooks/set-state-in-effect: off -- These effects synchronize request lifecycle state and server data. */
import { useEffect, useState } from 'react';
import { setupApi, type SetupPlatform, type SetupStatus } from '../../services/setupApi';

const platforms = ['telegram', 'instagram'] as const;
function fields(status: SetupStatus) {
  return {
    telegram: status.schedules.find(item => item.platform === 'telegram')?.times.join(', ') ?? '',
    instagram: status.schedules.find(item => item.platform === 'instagram')?.times.join(', ') ?? '',
  };
}

export function RecurringPostSettings() {
  const [status, setStatus] = useState<SetupStatus>();
  const [times, setTimes] = useState<Record<SetupPlatform, string>>({ telegram: '', instagram: '' });
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);

  async function load() {
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const result = await setupApi.status();
      setStatus(result);
      setTimes(fields(result));
    } catch {
      setError('Jadvalni yuklab bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => { void load(); }, []);

  async function save() {
    if (!status) return;
    const schedules = platforms.map(platform => ({
      platform, times: times[platform].split(',').map(time => time.trim()).filter(Boolean),
    }));
    if (schedules.some(({ times }) => times.length > 4 || new Set(times).size !== times.length ||
      times.some(time => !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)))) {
      setError('Har bir kanal uchun HH:MM formatida 4 tagacha takrorlanmaydigan vaqt kiriting.');
      return;
    }
    setBusy(true);
    setError('');
    setSaved(false);
    try {
      const result = await setupApi.schedules(schedules, status.revision);
      setStatus(result);
      setTimes(fields(result));
      setSaved(true);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Jadval saqlanmadi.');
    } finally {
      setBusy(false);
    }
  }

  return <section className="settings-card">
    <h3>Takroriy nashr jadvali</h3>
    {error && <p role="alert">{error}</p>}
    {saved && <p role="status">Jadval saqlandi.</p>}
    {status?.completed && <form className="settings-source-form" onSubmit={event => { event.preventDefault(); void save(); }}>
      <p>{status.timezone} · Vaqtlarni vergul bilan ajrating. Bo‘sh maydon kanal jadvalini o‘chiradi.</p>
      <p>Umumiy kunlik nashr limiti · {status.dailyPostLimit} ta</p>
      <div className="settings-form-grid">
        {platforms.map(platform => <label key={platform}>{platform === 'telegram' ? 'Telegram' : 'Instagram'}
          <input className="settings-input" disabled={busy} value={times[platform]} placeholder="09:00, 18:00" onChange={event => {
            setTimes(current => ({ ...current, [platform]: event.target.value }));
            setSaved(false);
          }} />
        </label>)}
      </div>
      <div className="settings-form-actions">
        <button type="submit" className="settings-button settings-primary" disabled={busy}>Jadvalni saqlash</button>
        <button type="button" className="settings-button" disabled={busy} onClick={() => void load()}>Yangilash</button>
      </div>
    </form>}
    {!status?.completed && <div className="settings-form-actions">
      <button type="button" className="settings-button" disabled={busy} onClick={() => void load()}>Yangilash</button>
    </div>}
  </section>;
}
