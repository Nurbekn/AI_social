import { Link } from 'react-router-dom';
import { Rocket, ShieldCheck, CheckCircle2, CircleAlert, RefreshCw, ChevronDown, ArrowRight, Loader2, Lock, Play } from 'lucide-react';
import type { SetupPayload, SetupValidation } from '../../services/setupApi';

type Props = {
  config: SetupPayload;
  validation?: SetupValidation;
  busy: boolean;
  onCheck: () => void;
  onStart: () => void;
  onEdit: (step: number) => void;
  onResumeChange: (value: boolean) => void;
};

const fixes: Record<string, { title: string; hint: string; step?: number }> = {
  'Brand DNA': { title: 'Brend sozlamalari', hint: 'Brend nomi, auditoriya va mavzularni tekshiring.', step: 0 },
  telegram: { title: 'Telegram', hint: 'Bot administrator ekanini va nashr ruxsatini tekshiring.', step: 1 },
  instagram: { title: 'Instagram', hint: 'Instagram akkaunti va nashr ruxsatini tekshiring.', step: 1 },
  'AI provider': { title: 'AI modellari', hint: 'Kamida bitta ruxsatli AI providerni sozlang.', step: 2 },
  'Research sources': { title: 'Yangilik manbalari', hint: 'Kamida bitta faol research manbasi kerak.' },
  Scheduler: { title: 'Avtomatik vazifalar', hint: 'Backend scheduler xizmatini faollashtirish kerak.' },
  'Asosiy kanal': { title: 'Asosiy kanal', hint: 'Asosiy ish kanalini tanlang.', step: 1 },
  Xavfsizlik: { title: 'Xavfsizlik', hint: 'Emergency Stop va ishga tushirish holatini tekshiring.' },
  'Ish rejimi': { title: 'Ish rejimi', hint: 'Tanlangan rejim uchun nashr ruxsatlari kerak.', step: 3 },
  'Telegram bildirishnomalari': { title: 'Shaxsiy bildirishnomalar', hint: 'Bot bilan shaxsiy chat va owner chat sozlamalarini tekshiring.', step: 3 },
  'Media preparation': { title: 'Media tayyorlash', hint: 'Media sozlamalari va generator mavjudligini tekshiring.', step: 3 },
  'Mavjud vazifalar': { title: 'Kutilayotgan vazifalar', hint: 'Eski vazifalarni davom ettirishga ruxsat bering.' },
};

export function LaunchStep({ config, validation, busy, onCheck, onStart, onEdit, onResumeChange }: Props) {
  const checks = validation?.checks ?? [];
  const passed = checks.filter(item => item.ok);
  const failed = checks.filter(item => !item.ok);
  const percent = checks.length ? Math.round(passed.length / checks.length * 100) : 0;
  const ready = validation?.ready === true;

  return <section className="launch-center">
    <header className="launch-heading">
      <div className="launch-icon"><Rocket size={34} /></div>
      <h2>Launch Center</h2>
      <p>AI jamoangizni ishga tushirishdan oldin barcha sozlamalarni tekshiring.</p>
    </header>

    <article className="launch-card">
      <div className="launch-brand">
        <div className="launch-avatar">{config.name.charAt(0).toUpperCase()}</div>
        <div><h3>{config.name}</h3><p>{config.keywords.join(' · ')}</p></div>
        <button type="button" className="launch-link" disabled={busy} onClick={() => onEdit(0)}>Tahrirlash</button>
      </div>
      <div className="launch-summary-grid">
        <div><small>Kanallar</small><strong>{config.channels.map(channel => channel === 'telegram' ? 'Telegram' : 'Instagram').join(' · ')}</strong></div>
        <div><small>Ish rejimi</small><strong>{config.mode === 'COPILOT' ? 'Copilot' : 'Autonomous'}</strong></div>
        {config.schedules.map(({ platform, times }) => <div key={platform}><small>{platform === 'telegram' ? 'Telegram' : 'Instagram'}</small><strong>{[...times].sort().join(' · ')}</strong></div>)}
        <div><small>Yangiliklarni kuzatish</small><strong>Har {config.researchIntervalHours} soatda</strong></div>
        <div><small>Asosiy kanal</small><strong>{config.primaryChannel === 'telegram' ? 'Telegram' : 'Instagram'}</strong></div>
        <div><small>Bildirishnomalar</small><strong>{config.ownerAlerts ? 'Yoqilgan' : 'O‘chirilgan'}</strong></div>
      </div>
    </article>

    <article className="launch-card">
      <div className="launch-readiness">
        <div className="launch-ring">
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r="42" className="launch-ring-track" />
            <circle cx="50" cy="50" r="42" pathLength="100" strokeDasharray={`${percent} 100`} className="launch-ring-progress" transform="rotate(-90 50 50)" />
          </svg>
          <strong>{validation ? `${percent}%` : '—'}</strong>
        </div>
        <div>
          <h3>{ready ? 'Jamoa tayyor!' : validation ? 'Sozlashni yakunlang' : 'Tekshiruv boshlanmagan'}</h3>
          <p>{validation ? `${passed.length} / ${checks.length} ta tekshiruv muvaffaqiyatli` : 'Ishga tushirishdan oldin ulanishlarni tekshiring.'}</p>
          {failed.length > 0 && <small className="launch-warning">{failed.length} ta muammo aniqlandi</small>}
        </div>
      </div>
      <button type="button" className="setup-button" disabled={busy} onClick={onCheck}>
        {busy ? <Loader2 size={18} className="launch-spinner" /> : <RefreshCw size={18} />}
        {busy ? 'Bajarilmoqda...' : validation ? 'Qayta tekshirish' : 'Barcha ulanishlarni tekshirish'}
      </button>
    </article>

    {failed.length > 0 && <section className="launch-check-list">
      <h3>Tuzatilishi kerak</h3>
      {failed.map(item => {
        const fix = fixes[item.name];
        return <article className="launch-check" key={item.name}>
          <CircleAlert size={22} className="launch-warning" />
          <div className="launch-check-text">
            <strong>{fix?.title ?? item.name}</strong>
            <p>{item.detail}</p>
            {fix && <small>{fix.hint}</small>}
            {fix?.step !== undefined && <button type="button" className="launch-link" disabled={busy} onClick={() => onEdit(fix.step!)}>Sozlash <ArrowRight size={14} /></button>}
            {item.name === 'Research sources' && <Link to="/intelligence" target="_blank" rel="noopener">Manbalarni sozlash</Link>}
          </div>
        </article>;
      })}
    </section>}

    {passed.length > 0 && <details className="launch-ready-list">
      <summary><CheckCircle2 size={21} /><span>Muvaffaqiyatli tekshiruvlar ({passed.length})</span><ChevronDown size={17} /></summary>
      {passed.map(item => <div className="launch-passed" key={item.name}>
        <CheckCircle2 size={17} /><div><strong>{fixes[item.name]?.title ?? item.name}</strong><p>{item.detail}</p></div>
      </div>)}
    </details>}

    <label className="setup-checkbox launch-resume">
      <input type="checkbox" checked={config.resumeExisting} disabled={busy} onChange={e => onResumeChange(e.target.checked)} />
      Avvalgi kutilayotgan vazifalarni davom ettirishga ruxsat beraman.
    </label>
    <div className="launch-safety"><ShieldCheck size={21} /><p>{config.mode === 'COPILOT' ? 'AI kontent tayyorlaydi. Nashr qilish sizning nazoratingizda.' : 'Start bosilgach avtomatik vazifalar va ruxsat etilgan nashrlar boshlanadi.'}</p></div>
    <button type="button" className="setup-start launch-start" disabled={busy || !ready} onClick={onStart}>
      {busy ? <Loader2 size={21} className="launch-spinner" /> : ready ? <Play size={21} /> : <Lock size={19} />}
      Start AI Team
    </button>
    {!ready && <small className="launch-start-hint">Barcha majburiy tekshiruvlar o‘tishi kerak.</small>}
  </section>;
}
