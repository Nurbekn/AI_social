import { useState } from 'react';
import {
  RefreshCw,
  ChevronDown,
  ExternalLink,
} from 'lucide-react';
import { BrandIcon } from '../../components/ui/BrandIcon';
import { apiRequest } from '../../services/apiClient';

type Gemini = {
  configured: boolean;
  connected: boolean;
  availableModels?: number;
  fundingVerified?: boolean;
  inferenceEnabled: boolean;
  model?: string | null;
};
type Antigravity = { installed: boolean; connected: boolean; executionEnabled: boolean };
type Quota = { available: boolean; remainingPercent?: number };

export function GoogleProvidersPanel() {
  const [gemini, setGemini] = useState<Gemini>();
  const [antigravity, setAntigravity] = useState<Antigravity>();
  const [quota, setQuota] = useState<Quota>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function inspect() {
    setBusy(true);
    setError('');
    try {
      const results = await Promise.allSettled([
        apiRequest<Gemini>('/api/providers/gemini/status'),
        apiRequest<Antigravity>('/api/providers/antigravity/status'),
      ]);
      const [geminiResult, antigravityResult] = results;
      setGemini(geminiResult.status === 'fulfilled' ? geminiResult.value : undefined);
      const session = antigravityResult.status === 'fulfilled' ? antigravityResult.value : undefined;
      setAntigravity(session);
      setQuota(session?.connected
        ? await apiRequest<Quota>('/api/providers/antigravity/quota').catch(() => undefined)
        : undefined);
      if (results.some(result => result.status === 'rejected'))
        setError('A provider could not be checked. Verify its local configuration and connection.');
    } finally { setBusy(false); }
  }

  return (
    <div className="google-provider-stack">
      <article className="provider-card">
        <header className="provider-heading">
          <span className="provider-logo">
            <BrandIcon brand="gemini" size={38} />
          </span>

          <div className="provider-info">
            <h3>Google Gemini</h3>
            <p>API orqali ulanish</p>
          </div>

          <span
            className="provider-status"
            data-state={
              busy
                ? 'loading'
                : gemini?.connected &&
                    gemini.inferenceEnabled
                  ? 'ready'
                  : gemini
                    ? 'attention'
                    : 'unknown'
            }
          >
            <i />

            {busy
              ? 'Tekshirilmoqda'
              : gemini?.connected &&
                  gemini.inferenceEnabled
                ? 'Tayyor'
                : gemini
                  ? 'Sozlash kerak'
                  : 'Tekshirilmagan'}
          </span>
        </header>

        {error && (
          <p role="alert" className="provider-error">
            {error}
          </p>
        )}

        {gemini?.connected ? (
          <div className="provider-protection">
            <div>
              <span>Mavjud modellar</span>
              <strong>{gemini.availableModels ?? 0}</strong>
            </div>

            <div>
              <span>Faol model</span>
              <strong>
                {gemini.model || 'Tanlanmagan'}
              </strong>
            </div>

            {!gemini.inferenceEnabled && (
              <p>
                AI so‘rovlari uchun bepul tarif
                va ruxsatlarni tasdiqlash kerak.
              </p>
            )}
          </div>
        ) : (
          <div className="provider-notice">
            Gemini orqali AI modellardan foydalanish
            uchun API kalitini sozlang va ulanishni
            tekshiring.
          </div>
        )}

        <a
          className="provider-external"
          href="https://aistudio.google.com/apikey"
          target="_blank"
          rel="noopener noreferrer"
        >
          Gemini API kalitini olish
          <ExternalLink size={15} />
        </a>

        <button
          className="provider-primary"
          disabled={busy}
          onClick={() => void inspect()}
        >
          <RefreshCw
            size={17}
            className={busy ? 'provider-spin' : ''}
          />
          {busy ? 'Tekshirilmoqda...' : 'Ulanishni tekshirish'}
        </button>
      </article>

      <details className="provider-card provider-details">
        <summary>
          <BrandIcon brand="antigravity" size={28} />

          <div className="provider-info">
            <strong>Antigravity</strong>
            <p>Qo‘shimcha integratsiya</p>
          </div>

          <ChevronDown size={17} />
        </summary>

        <div className="provider-protection">
          <p>
            {antigravity?.connected
              ? 'Akkaunt ulangan'
              : antigravity?.installed
                ? 'Akkauntga kirish kerak'
                : antigravity
                  ? 'Lokal dastur topilmadi'
                  : 'Ulanish tekshirilmagan'}
          </p>

          {quota?.available &&
            typeof quota.remainingPercent === 'number' && (
              <div>
                <span>Qolgan quota</span>
                <strong>
                  {quota.remainingPercent.toFixed(1)}%
                </strong>
              </div>
            )}

          <p>
            Avtomatik AI inference integratsiyasi
            hozircha faol emas.
          </p>

          <button
            disabled={busy}
            onClick={() => void inspect()}
          >
            Ulanishni tekshirish
          </button>
        </div>
      </details>
    </div>
  );
}
