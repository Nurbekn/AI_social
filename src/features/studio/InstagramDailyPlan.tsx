import { useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, Clock, Sparkles, Upload } from 'lucide-react';
import { apiRequest } from '../../services/apiClient';
import { tashkentNow } from './studioFormat';

interface AutoReelSettings {
  autoPublishPixabayReel: boolean;
  autoReelLanguage: 'en' | 'uz';
  autoReelEditMode: 'informative_en' | 'pro_edit' | 'voiceover';
}

interface DailyStatusPayload {
  dayKey: string;
  prepStatus: 'PENDING' | 'READY' | 'FAILED';
  remindedAt: string | null;
  outcome: 'PENDING' | 'REEL_PUBLISHED' | 'AUTO_POST_PUBLISHED' | 'SKIPPED';
  outcomeDetail?: string;
  nextMilestone: '10:00' | '20:00' | null;
  settings?: AutoReelSettings;
  pixabayConfigured?: boolean;
}

interface InstagramDailyPlanProps {
  publishedToday: boolean;
  onJumpToUpload: () => void;
}

function hasLocalReelPack(): boolean {
  try {
    const raw = localStorage.getItem('ai-os-reels-studio-v1');
    if (!raw) return false;
    const parsed = JSON.parse(raw) as { pack?: unknown };
    return Boolean(parsed?.pack);
  } catch {
    return false;
  }
}

function formatCountdown(remainingMinutes: number): string {
  const hours = Math.floor(remainingMinutes / 60);
  const mins = remainingMinutes % 60;
  if (hours <= 0) return `${mins} daq qoldi`;
  if (mins === 0) return `${hours} soat qoldi`;
  return `${hours}s ${mins}d qoldi`;
}

export function InstagramDailyPlan({ publishedToday, onJumpToUpload }: InstagramDailyPlanProps) {
  const [status, setStatus] = useState<DailyStatusPayload | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  const autoReelEnabled = status?.settings?.autoPublishPixabayReel ?? true;
  const autoReelLang = status?.settings?.autoReelLanguage ?? 'en';
  const autoReelEditMode = status?.settings?.autoReelEditMode ?? 'informative_en';

  async function patchAutoReelSettings(patch: Partial<AutoReelSettings>) {
    if (savingSettings) return;
    setSavingSettings(true);
    try {
      const updated = await apiRequest<AutoReelSettings>(
        '/api/video/reels/daily-settings',
        'PATCH',
        10_000,
        patch,
      );
      setStatus((prev) =>
        prev
          ? { ...prev, settings: updated }
          : {
              dayKey: '',
              prepStatus: 'PENDING',
              remindedAt: null,
              outcome: 'PENDING',
              nextMilestone: '20:00',
              settings: updated,
            },
      );
    } catch {
      /* ignore transient toggle error */
    } finally {
      setSavingSettings(false);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () => {
      void apiRequest<DailyStatusPayload | null>('/api/video/reels/daily-status', 'GET', 10_000, undefined, 'json', controller.signal)
        .then((data) => { if (!controller.signal.aborted && data) setStatus(data); })
        .catch(() => undefined);
    };
    refresh();
    window.addEventListener('reels:published', refresh);
    return () => {
      controller.abort();
      window.removeEventListener('reels:published', refresh);
    };
  }, []);

  const { minutes } = tashkentNow(new Date(), 'Asia/Tashkent');
  const prepStatus = status?.prepStatus;
  const morningReady = publishedToday || status?.outcome === 'REEL_PUBLISHED' || prepStatus === 'READY' || (!prepStatus && (minutes >= 10 * 60 || hasLocalReelPack()));
  const morningFailed = prepStatus === 'FAILED';
  const morningTone = morningReady ? 'ok' : 'warn';
  const morningLabel = morningReady ? 'Tayyor' : morningFailed ? 'Xatolik' : 'Kutilmoqda';

  const outcome = status?.outcome;
  const targetMinutes = autoReelEnabled ? 10 * 60 : 20 * 60;
  const publishWindowReached = minutes >= targetMinutes;
  const inActiveFallbackWindow = Boolean(status) && minutes >= targetMinutes && minutes < targetMinutes + 15;
  const publishCountdown = targetMinutes - minutes;
  const isDone = publishedToday || outcome === 'REEL_PUBLISHED' || outcome === 'AUTO_POST_PUBLISHED';
  const isSkipped = outcome === 'SKIPPED';

  const eveningTone = isDone ? 'ok' : isSkipped ? 'warn' : inActiveFallbackWindow ? 'active' : 'muted';
  const eveningLabel =
    outcome === 'REEL_PUBLISHED'
      ? 'Reel joylandi'
      : outcome === 'AUTO_POST_PUBLISHED'
        ? 'Avto-post joylandi'
        : publishedToday
          ? 'Bajarildi'
          : isSkipped
            ? 'O‘tkazib yuborildi'
            : inActiveFallbackWindow
              ? 'Tekshirilmoqda'
              : publishWindowReached
                ? autoReelEnabled
                  ? 'Avto-yig‘ish kutilmoqda'
                  : 'Kutilmoqda'
                : formatCountdown(publishCountdown);

  return (
    <article className="ig-plan-card" aria-label="Bugungi Instagram rejasi">
      <div className="ig-plan-head">
        <div className="ig-plan-title">
          <span className="ig-plan-icon" aria-hidden="true">
            <Sparkles size={16} />
          </span>
          <div>
            <h2>Bugungi Instagram rejasi</h2>
            <small>
              Asia/Tashkent vaqti bo‘yicha kunlik jadval
            </small>
          </div>
        </div>
        <button type="button" className="studio-btn studio-btn--primary" onClick={() => {
          onJumpToUpload();
          requestAnimationFrame(() => window.dispatchEvent(new Event('reels:open-montage')));
        }}>
          <Upload size={15} aria-hidden="true" />
          Video va musiqa yuklash
        </button>
      </div>

      <ol className="ig-plan-timeline">
        <li className="ig-plan-step" data-tone={morningTone}>
          <span className="ig-plan-time">10:00</span>
          <span className="ig-plan-node" aria-hidden="true">
            {morningReady ? <CheckCircle2 size={15} /> : morningFailed ? <AlertTriangle size={15} /> : <Clock size={15} />}
          </span>
          <span className="ig-plan-text">Reels g‘oyasi va promptlar tayyor</span>
          <span className={`studio-chip ${morningReady ? 'studio-chip--ok' : 'studio-chip--warn'}`}>
            {morningLabel}
          </span>
        </li>
        <li className="ig-plan-step" data-tone={eveningTone}>
          <span className="ig-plan-time">{autoReelEnabled ? '10:00' : '20:00'}</span>
          <span className="ig-plan-node" aria-hidden="true">
            {isDone ? <CheckCircle2 size={15} /> : isSkipped ? <AlertTriangle size={15} /> : <Clock size={15} />}
          </span>
          <span className="ig-plan-text">
            {autoReelEnabled
              ? '10:00 da Avto-Reel chiqadi (oflayn bo‘lsa, onlayn bo‘lgach)'
              : 'Yuklanmasa, avto rasmli post chiqadi'}
          </span>
          <span
            className={`studio-chip ${
              isDone
                ? 'studio-chip--ok'
                : isSkipped
                  ? 'studio-chip--warn'
                  : inActiveFallbackWindow
                    ? 'studio-chip--blue'
                    : 'studio-chip--muted'
            }`}
            title={isSkipped ? status?.outcomeDetail : undefined}
          >
            {eveningLabel}
          </span>
        </li>
      </ol>

      <div className="ig-autoreel-bar" role="region" aria-label="Avto-Reel sozlamalari">
        <button
          type="button"
          className={`ig-autoreel-toggle ${autoReelEnabled ? 'is-on' : ''}`}
          aria-pressed={autoReelEnabled}
          disabled={savingSettings}
          onClick={() => void patchAutoReelSettings({ autoPublishPixabayReel: !autoReelEnabled })}
        >
          <span className="ig-autoreel-dot" aria-hidden="true" />
          <span>Avto-Reel rejimi (Pixabay): {autoReelEnabled ? 'YOQILGAN' : 'O‘CHIRILGAN'}</span>
        </button>
        <div className="ig-autoreel-lang" role="group" aria-label="Avto-Reel formati">
          <button
            type="button"
            className={`ig-autoreel-pill ${autoReelEditMode === 'informative_en' ? 'is-active' : ''}`}
            aria-pressed={autoReelEditMode === 'informative_en'}
            disabled={savingSettings || !autoReelEnabled}
            onClick={() => void patchAutoReelSettings({ autoReelEditMode: 'informative_en' })}
          >
            🎓 Foydali (45–75s)
          </button>
          <button
            type="button"
            className={`ig-autoreel-pill ${autoReelEditMode === 'pro_edit' ? 'is-active' : ''}`}
            aria-pressed={autoReelEditMode === 'pro_edit'}
            disabled={savingSettings || !autoReelEnabled}
            onClick={() => void patchAutoReelSettings({ autoReelEditMode: 'pro_edit' })}
          >
            🔥 Pro Edit (12s)
          </button>
          <button
            type="button"
            className={`ig-autoreel-pill ${autoReelEditMode === 'voiceover' ? 'is-active' : ''}`}
            aria-pressed={autoReelEditMode === 'voiceover'}
            disabled={savingSettings || !autoReelEnabled}
            onClick={() => void patchAutoReelSettings({ autoReelEditMode: 'voiceover' })}
          >
            🎙️ Qisqa (20s)
          </button>
        </div>
        <div className="ig-autoreel-lang" role="group" aria-label="Avto-Reel tili">
          <button
            type="button"
            className={`ig-autoreel-pill ${autoReelLang === 'en' ? 'is-active' : ''}`}
            aria-pressed={autoReelLang === 'en'}
            disabled={savingSettings || !autoReelEnabled}
            onClick={() => void patchAutoReelSettings({ autoReelLanguage: 'en' })}
          >
            🇺🇸 EN (ovozli)
          </button>
          <button
            type="button"
            className={`ig-autoreel-pill ${autoReelLang === 'uz' ? 'is-active' : ''}`}
            aria-pressed={autoReelLang === 'uz'}
            disabled={savingSettings || !autoReelEnabled}
            onClick={() => void patchAutoReelSettings({ autoReelLanguage: 'uz' })}
          >
            🇺🇿 UZ (musiqa+matn)
          </button>
        </div>
      </div>
    </article>
  );
}
