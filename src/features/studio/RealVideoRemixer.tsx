import { useRef, useState, type FormEvent } from 'react';
import { apiRequest } from '../../services/apiClient';
import { StudioFileInput } from './StudioFileInput';

const MiB = 1024 ** 2;
type RemixResult = { filename: string; durationSec: number };

export function RealVideoRemixer() {
  const [coldOpen, setColdOpen] = useState(false);
  const [result, setResult] = useState<RemixResult>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);

  async function remix(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    setError('');
    const form = new FormData(event.currentTarget);
    const clip = form.get('clip');
    if (!(clip instanceof File) || !clip.size || clip.size > 512 * MiB) {
      setError('512 MB gacha MP4 video tanlang.');
      return;
    }
    for (const [key, limit] of Object.entries({ subtitles: 256 * 1024, music: 30 * MiB })) {
      const file = form.get(key);
      if (!(file instanceof File) || !file.size) form.delete(key);
      else if (file.size > limit) {
        setError(key === 'subtitles' ? 'SRT fayli 256 KB dan oshmasligi kerak.' : 'MP3 fayli 30 MB dan oshmasligi kerak.');
        return;
      }
    }
    if (!String(form.get('watermark') ?? '').trim()) form.delete('watermark');
    lock.current = true;
    setBusy(true);
    setResult(undefined);
    try {
      setResult(await apiRequest<RemixResult>('/api/video/remix', 'POST', 330_000, form));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Montaj bajarilmadi.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  return <section className="reels-studio" aria-label="Real Video Remixer">
    <h2>O‘z videongizni montaj qilish</h2>
    <form className="reels-card" onSubmit={remix}>
      <StudioFileInput
        label="MP4 video · 512 MB va 180 soniyagacha"
        name="clip"
        accept="video/mp4,.mp4"
        placeholder="MP4 video tanlash"
        required
        disabled={busy}
      />
      <label className="studio-field">Kadr uslubi
        <select name="layout" defaultValue="crop" disabled={busy}>
          <option value="crop">To‘liq ekran 9:16 (Crop)</option>
          <option value="blur">Podkast / Ekran (Blur fon)</option>
        </select>
      </label>
      <label className="studio-btn-row">
        <input type="checkbox" checked={coldOpen} onChange={event => setColdOpen(event.target.checked)} disabled={busy} />
        Cold Open qo‘shish
      </label>
      {coldOpen && <div className="reels-fields">
        <label className="studio-field">Boshlanish soniyasi
          <input type="number" name="coldOpenStartSec" min={0} max={178} step={0.001} defaultValue={0} required disabled={busy} />
        </label>
        <label className="studio-field">Davomiyligi · 2–4 soniya
          <input type="number" name="coldOpenDurationSec" min={2} max={4} step={0.001} defaultValue={2} required disabled={busy} />
        </label>
      </div>}
      <div className="reels-fields">
        <StudioFileInput
          label="SRT subtitr (ixtiyoriy)"
          name="subtitles"
          accept=".srt,application/x-subrip"
          placeholder="SRT fayl tanlash"
          disabled={busy}
        />
        <StudioFileInput
          label="Fon musiqasi MP3 (ixtiyoriy)"
          name="music"
          accept=".mp3,audio/mpeg"
          placeholder="MP3 fayl tanlash"
          disabled={busy}
        />
      </div>
      <label className="studio-field">Suv belgisi (ixtiyoriy)
        <input name="watermark" maxLength={48} placeholder="@kanalingiz" disabled={busy} />
      </label>
      <div className="studio-btn-row">
        <button className="studio-btn studio-btn--primary" disabled={busy}>Montaj qilish (1080×1920)</button>
        {busy && <span role="status">Lokal montaj bajarilmoqda…</span>}
      </div>
      {error && <p className="panel-note" data-tone="danger" role="alert">{error}</p>}
    </form>
    {result && <article className="reels-card">
      <h3>Tayyor Reel · {Number(result.durationSec.toFixed(2))}s</h3>
      <video className="remix-preview" controls preload="metadata" aria-label="Montaj qilingan Reel"
        src={`/api/video/reels/${result.filename}?inline=1`} />
      <a className="studio-btn" href={`/api/video/reels/${result.filename}`} download>MP4 yuklab olish</a>
    </article>}
  </section>;
}
