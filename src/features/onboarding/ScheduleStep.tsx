import {
  AlignLeft, Bell, CalendarClock, CalendarDays, CheckCircle2, Circle,
  Globe, Hand, Images, Moon, Orbit, Radar, Sun, Sunrise, WandSparkles, Zap,
} from 'lucide-react';
import type { SetupPlatform } from '../../services/setupApi';

type Mode = 'COPILOT' | 'AUTONOMOUS';
type Props = {
  channelTimes: Record<SetupPlatform, string[]>;
  interval: number;
  mode: Mode;
  timezone: string;
  channels: SetupPlatform[];
  autoRender: boolean;
  allowTextOnly: boolean;
  ownerAlerts: boolean;
  onTimesChange: (platform: SetupPlatform, value: string[]) => void;
  onIntervalChange: (value: number) => void;
  onModeChange: (value: Mode) => void;
  onAutoRenderChange: (value: boolean) => void;
  onTextOnlyChange: (value: boolean) => void;
  onOwnerAlertsChange: (value: boolean) => void;
};

const schedules: Record<number, string[]> = {
  1: ['12:00'],
  2: ['09:00', '18:00'],
  3: ['09:00', '13:00', '19:00'],
  4: ['08:00', '12:00', '16:00', '20:00'],
};
const pad = (value: number) => String(value).padStart(2, '0');
const hours = Array.from({ length: 24 }, (_, i) => pad(i));
const minutes = Array.from({ length: 60 }, (_, i) => pad(i));
const modes = [
  { id: 'COPILOT', title: 'Copilot', subtitle: 'Sen boshqarasan', icon: Hand,
    color: '#38bdf8', description: 'Agentlar kontent tayyorlaydi. Nashr qilish qarori senda qoladi.' },
  { id: 'AUTONOMOUS', title: 'Autonomous', subtitle: 'Avtomatik boshqaruv', icon: Zap,
    color: '#a78bfa', description: 'Agentlar ruxsat etilgan jadval asosida kontent tayyorlaydi va joylaydi.' },
] as const;

function Toggle({ title, description, checked, onChange }: {
  title: string;
  description: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <button type="button" className="schedule-toggle" role="switch"
      aria-checked={checked} aria-label={title} onClick={() => onChange(!checked)}>
      <span className="schedule-toggle-text">
        <strong>{title}</strong>
        <small>{description}</small>
      </span>
      <span className="schedule-switch" data-checked={checked} aria-hidden="true"><span /></span>
    </button>
  );
}

function ChannelSchedule({ platform, times, onTimesChange }: {
  platform: SetupPlatform; times: string[]; onTimesChange: (times: string[]) => void;
}) {
  const sortedTimes = [...times].sort();
  const preset = schedules[times.length] ?? schedules[2];

  function changeCount(count: number) {
    const next = times.slice(0, count);
    for (const time of [...schedules[count], ...hours.map(hour => hour + ':00')]) {
      if (next.length >= count) break;
      if (!next.includes(time)) next.push(time);
    }
    onTimesChange(next);
  }

  function changeTime(index: number, hour: string, minute: string) {
    onTimesChange(times.map((time, i) => i === index ? hour + ':' + minute : time));
  }

  return (
      <article className="schedule-card">
        <div className="schedule-card-heading">
          <CalendarDays size={21} color="#a78bfa" />
          <div><h3>{platform === 'telegram' ? 'Telegram' : 'Instagram'} nashr jadvali</h3><p>Kunlik postlar sonini tanlang.</p></div>
        </div>
        <div className="schedule-count-grid">
          {[1, 2, 3, 4].map(count => (
            <button type="button" key={count} data-selected={times.length === count}
              aria-pressed={times.length === count} onClick={() => changeCount(count)}>
              <strong>{count}</strong><small>post/kun</small>
            </button>
          ))}
        </div>
        <div className="schedule-time-heading">
          <strong>Nashr vaqtlari</strong>
          <button type="button" className="schedule-preset" onClick={() => onTimesChange([...preset])}>
            <WandSparkles size={15} /> Tayyor jadval
          </button>
        </div>
        <div className="schedule-times">
          {times.map((time, index) => {
            const [savedHour, savedMinute] = time.split(':');
            const hour = hours.includes(savedHour) ? savedHour : '00';
            const minute = minutes.includes(savedMinute) ? savedMinute : '00';
            const numericHour = Number(hour);
            const Icon = numericHour < 12 ? Sunrise : numericHour < 17 ? Sun : Moon;
            return (
              <div className="schedule-time-row" key={index}>
                <div className="schedule-clock-icon"><Icon size={22} /></div>
                <div className="schedule-time-label">
                  <strong>{index + 1}-post</strong>
                  <small>{numericHour < 12 ? 'Ertalab' : numericHour < 17 ? 'Kunduz' : 'Kechqurun'}</small>
                </div>
                <select aria-label={`${index + 1}-post soati`} value={time ? hour : ''}
                  onChange={e => changeTime(index, e.target.value, minute)}>
                  {!time && <option value="" disabled>––</option>}
                  {hours.map(value => <option key={value}>{value}</option>)}
                </select>
                <span>:</span>
                <select aria-label={`${index + 1}-post minuti`} value={time ? minute : ''}
                  onChange={e => changeTime(index, hour, e.target.value)}>
                  {!time && <option value="" disabled>––</option>}
                  {minutes.map(value => <option key={value}>{value}</option>)}
                </select>
              </div>
            );
          })}
        </div>
        {new Set(times).size !== times.length && <p role="alert">Post vaqtlari bir xil bo‘lmasligi kerak.</p>}
        <div className="schedule-timeline">
          <div className="schedule-timeline-track">
            {sortedTimes.filter(time => /^([01]\d|2[0-3]):[0-5]\d$/.test(time)).map((time, index) => {
              const [hour, minute] = time.split(':').map(Number);
              return <span key={time + '-' + index} className="schedule-timeline-point"
                style={{ left: (hour * 60 + minute) / 1440 * 100 + '%' }} title={time} />;
            })}
          </div>
          <div className="schedule-timeline-labels">
            {['00:00', '06:00', '12:00', '18:00', '24:00'].map(time => <small key={time}>{time}</small>)}
          </div>
        </div>
      </article>
  );
}

export function ScheduleStep({
  channelTimes, interval, mode, timezone, channels, autoRender, allowTextOnly,
  ownerAlerts, onTimesChange, onIntervalChange, onModeChange, onAutoRenderChange,
  onTextOnlyChange, onOwnerAlertsChange,
}: Props) {
  return (
    <section className="smart-schedule">
      <header className="schedule-heading">
        <div className="schedule-main-icon"><CalendarClock size={28} /></div>
        <div><h2>Smart Schedule</h2><p>AI jamoangizning ish tartibini belgilang.</p></div>
      </header>
      <div className="schedule-timezone"><Globe size={16} />{timezone} · 24 soatlik format</div>

      {channels.map(platform => <ChannelSchedule key={platform} platform={platform} times={channelTimes[platform]}
        onTimesChange={times => onTimesChange(platform, times)} />)}


      <article className="schedule-card">
        <div className="schedule-card-heading">
          <Radar size={22} color="#38bdf8" />
          <div><h3>Yangiliklarni kuzatish</h3><p>Internetni qanchalik tez-tez tekshiramiz?</p></div>
        </div>
        <div className="schedule-interval-grid">
          {[3, 4, 5, 6].map(value => (
            <button type="button" key={value} data-selected={interval === value}
              aria-pressed={interval === value} onClick={() => onIntervalChange(value)}>
              {value} soat
            </button>
          ))}
        </div>
        <small>Jamoa ishlayotganida kuniga taxminan {Number((24 / interval).toFixed(1))} marta yangiliklar tekshiriladi.</small>
      </article>

      <div className="schedule-mode-section">
        <h3>AI jamoaning ish rejimi</h3>
        {modes.map(({ id, title, subtitle, icon: Icon, color, description }) => {
          const selected = mode === id;
          return (
            <button type="button" className="schedule-mode-card" data-selected={selected}
              aria-pressed={selected} key={id} onClick={() => onModeChange(id)}>
              <Icon size={28} color={color} />
              <div><strong>{title}</strong><small>{subtitle}</small><p>{description}</p></div>
              {selected ? <CheckCircle2 size={21} color={color} /> : <Circle size={21} />}
            </button>
          );
        })}
      </div>

      <article className="schedule-card">
        <div className="schedule-card-heading">
          <Images size={22} color="#ec4899" />
          <div><h3>Media tayyorlash</h3><p>Kontentning vizual ko‘rinishini boshqaring.</p></div>
        </div>
        <Toggle title="Avtomatik brendli grafiklar"
          description="Qo‘shimcha AI xarajatisiz lokal grafik tayyorlash."
          checked={autoRender} onChange={onAutoRenderChange} />
        {channels.includes('telegram') && (
          <>
            <div className="schedule-divider" />
            <div className="schedule-inline-heading"><AlignLeft size={17} /> Telegram</div>
            <Toggle title="Matnli postlarga ruxsat"
              description="Rasm talab qilinmaydigan postlarni tayyorlash mumkin."
              checked={allowTextOnly} onChange={onTextOnlyChange} />
          </>
        )}
        {channels.includes('instagram') && (
          <p className="schedule-notice">Instagram postlari uchun mos rasm yoki video talab qilinadi.</p>
        )}
        <small>Generativ GPT Image va Gemini Image hozircha avtomatik media provider sifatida ulanmagan.</small>
      </article>

      <article className="schedule-card">
        <div className="schedule-card-heading">
          <Bell size={22} color="#fb923c" />
          <div><h3>Bildirishnomalar</h3><p>Muhim yangiliklardan xabardor bo‘ling.</p></div>
        </div>
        <Toggle title="Shaxsiy Telegram xabarlari"
          description="Muhim postlar bo‘yicha bildirishnoma olish."
          checked={ownerAlerts} onChange={onOwnerAlertsChange} />
        {ownerAlerts && (
          <p className="schedule-notice">Botga /start yuboring. Shaxsiy chat ulanishi Start bosqichida tekshiriladi.</p>
        )}
      </article>

      <article className="schedule-preview">
        <div className="schedule-card-heading">
          <Orbit size={26} color="#a78bfa" />
          <div><h3>Atlas — ish rejasi</h3><p>Tanlovlaringiz asosida shakllantirildi.</p></div>
        </div>
        <div className="schedule-preview-grid">
          <div><small>Kunlik postlar</small><strong>{channels.reduce((count, platform) => count + channelTimes[platform].length, 0)} ta</strong></div>
          <div><small>Research</small><strong>Har {interval} soatda</strong></div>
          {channels.map(platform => <div key={platform}><small>{platform === 'telegram' ? 'Telegram' : 'Instagram'}</small><strong>{[...channelTimes[platform]].sort().join(' · ')}</strong></div>)}
          <div><small>Ish rejimi</small><strong>{mode === 'COPILOT' ? 'Copilot' : 'Autonomous'}</strong></div>
        </div>
        <p>{mode === 'COPILOT'
          ? 'Nashr qilish sening nazoratingda qoladi.'
          : 'Avtomatik ish faqat Start va majburiy tekshiruvlardan keyin boshlanadi.'}</p>
      </article>
    </section>
  );
}
