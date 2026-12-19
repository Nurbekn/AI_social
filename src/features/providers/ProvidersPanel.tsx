/* eslint react-hooks/set-state-in-effect: off -- These effects synchronize request lifecycle state and server data. */
import {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';

import {
  Plus,
  RefreshCw,
  LogOut,
  ExternalLink,
  ShieldCheck,
  ChevronDown,
  CheckCircle2,
  CircleAlert,
  LoaderCircle,
  Cpu,
} from 'lucide-react';

import {
  ExternalLink as ExternalBrowserLink,
} from '../../components/common/ExternalLink';

import { BrandIcon } from '../../components/ui/BrandIcon';
import { providerApi } from '../../services/providerApi';

import type {
  GptStatus,
  GptProfile,
  GptModel,
} from '../../services/providerApi';

import { GoogleProvidersPanel } from './GoogleProvidersPanel';
import './providers.css';

export function ProvidersPanel({
  onBusyChange,
}: {
  onBusyChange?: (busy: boolean) => void;
}) {
  const [status, setStatus] =
    useState<GptStatus | null>(null);

  const [profiles, setProfiles] =
    useState<GptProfile[]>([]);

  const [models, setModels] =
    useState<GptModel[]>([]);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [stale, setStale] = useState(false);

  const lock = useRef(false);

  const refresh = useCallback(async () => {
    const current = await providerApi.status();
    const accounts = await providerApi.profiles();

    const availableModels =
      current.status === 'connected' && current.sharing
        ? await providerApi.models()
        : [];

    setStatus(current);
    setProfiles(accounts);
    setModels(availableModels);
    setConfirmed(false);
    setStale(false);
  }, []);

  const run = useCallback(async (
    action: () => Promise<unknown>,
  ) => {
    if (lock.current) return;

    lock.current = true;

    setBusy(true);
    onBusyChange?.(true);
    setError('');

    try {
      await action();
      await refresh();
    } catch (err) {
      setStale(true);

      const message = err instanceof Error
        ? err.message
        : 'Ulanishni tekshirib bo‘lmadi.';

      setError(
        /operation in progress/i.test(message)
          ? 'ChatGPT hozir boshqa operatsiyani bajarmoqda. ' +
            'U tugagach, ulanishni qayta tekshiring.'
          : message,
      );
    } finally {
      lock.current = false;
      setBusy(false);
      onBusyChange?.(false);
    }
  }, [refresh, onBusyChange]);

  useEffect(() => {
    void run(async () => {});
  }, [run]);

  const connected = status?.status === 'connected';

  const ready =
    connected &&
    status.sharing &&
    status.usageConfirmed &&
    !stale &&
    models.length > 0;

  const state = busy
    ? 'loading'
    : stale || !status
      ? 'unknown'
      : connected
        ? 'ready'
        : 'offline';

  const stateLabel = busy
    ? 'Tekshirilmoqda'
    : stale || !status
      ? 'Tekshirish kerak'
      : connected
        ? 'Akkaunt ulangan'
        : 'Ulanmagan';

  const modelReadiness = !connected
    ? 'Akkaunt ulangandan keyin modellar tekshiriladi.'
    : !status.sharing
      ? 'Model ulashish o‘chiq.'
      : !status.usageConfirmed
        ? 'Model ishlatish uchun xarajatlar tasdig‘i kerak.'
        : models.length
          ? `${models.length} ta ruxsatli GPT modeli mavjud.`
          : 'Akkaunt ulangan, ammo ruxsatli model topilmadi. GPT_ALLOWED_MODELS sozlamasini tekshiring.';

  return (
    <section className="providers-panel">
      <article className="provider-card">
        <header className="provider-heading">
          <span className="provider-logo">
            <BrandIcon brand="chatgpt" size={38} />
          </span>

          <div className="provider-info">
            <h3>ChatGPT</h3>
            <p>Obuna orqali AI modellari</p>
          </div>

          <span
            className="provider-status"
            data-state={state}
          >
            <i />
            {stateLabel}
          </span>

          <button
            type="button"
            className="provider-icon-button"
            title="Ulanishni tekshirish"
            aria-label="Ulanishni tekshirish"
            disabled={busy}
            onClick={() => void run(async () => {})}
          >
            <RefreshCw
              size={17}
              className={busy ? 'provider-spin' : ''}
            />
          </button>
        </header>

        <div className="provider-readiness" data-ready={ready}>
          {ready
            ? <CheckCircle2 size={17} />
            : <CircleAlert size={17} />}
          <span>{modelReadiness}</span>
        </div>

        {error && (
          <div className="provider-notice"
            data-type="warning" role="alert">
            <CircleAlert size={20} />
            <span>{error}</span>
          </div>
        )}

        {busy && (
          <div className="provider-notice" role="status">
            <LoaderCircle
              size={19}
              className="provider-spin"
            />

            <span>
              Ulanish tekshirilmoqda. Agar login oynasi
              ochilgan bo‘lsa, kirishni yakunlang.
            </span>
          </div>
        )}

        {!connected && status && !stale && (
          <button
            className="provider-primary"
            disabled={busy}
            onClick={() => void run(providerApi.connect)}
          >
            <BrandIcon brand="chatgpt" size={22} />
            ChatGPT orqali kirish
          </button>
        )}

        {profiles.length > 0 && (
          <div className="provider-accounts">
            <small className="provider-eyebrow">
              AKKAUNTLAR
            </small>

            {profiles.map(profile => {
              const active =
                profile.id === status?.profileId;

              return (
                <div className="provider-account"
                  key={profile.id}>

                  <div className="provider-avatar">
                    {(profile.email ?? profile.label)
                      .charAt(0).toUpperCase()}
                  </div>

                  <div className="provider-info">
                    <strong>{profile.label}</strong>
                    <p>{profile.email ?? 'ChatGPT'}</p>
                  </div>

                  {active ? (
                    <span className="provider-selected">
                      <CheckCircle2 size={17} />
                      Faol
                    </span>
                  ) : (
                    <button
                      disabled={busy || stale}
                      onClick={() => void run(
                        () => providerApi.select(profile.id)
                      )}
                    >
                      Tanlash
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {connected && (
          <>
            <button
              className="provider-add"
              disabled={busy || stale}
              onClick={() => void run(
                providerApi.addAccount
              )}
            >
              <Plus size={19} />
              Akkaunt qo‘shish
            </button>

            <details className="provider-details">
              <summary>
                <Cpu size={20} />
                Mavjud modellar
                <span className="provider-count">
                  {models.length}
                </span>
                <ChevronDown size={17} />
              </summary>

              <div className="provider-models">
                {models.map(model => (
                  <span key={model.slug}>
                    {model.displayName || model.slug}
                  </span>
                ))}

                {!models.length && (
                  <p>Mavjud model topilmadi.</p>
                )}
              </div>
            </details>

            <details
              className="provider-details"
              open={!status.usageConfirmed || undefined}
            >
              <summary>
                <ShieldCheck size={20} />
                Xarajatlar himoyasi
                <ChevronDown size={17} />
              </summary>

              <div className="provider-protection">
                <div>
                  <span>Shaxsiy quota zaxirasi</span>
                  <strong>50% maqsad</strong>
                </div>

                <div>
                  <span>Pullik fallback</span>
                  <strong className="provider-safe">
                    O‘chirilgan
                  </strong>
                </div>

                <p>
                  ChatGPT qolgan limitni AI OS'ga
                  ko‘rsatmaydi. Shu sababli 50%
                  zaxira kafolatlanmaydi.
                </p>

                <ExternalBrowserLink
                  href="https://chatgpt.com/settings/usage"
                >
                  Obuna limitlarini ko‘rish
                  <ExternalLink size={14} />
                </ExternalBrowserLink>

                {status.usageConfirmed ? (
                  <span className="provider-selected">
                    <CheckCircle2 size={17} />
                    Foydalanish tasdiqlangan
                  </span>
                ) : (
                  <>
                    <label className="provider-check">
                      <input
                        type="checkbox"
                        checked={confirmed}
                        disabled={busy || stale}
                        onChange={event =>
                          setConfirmed(event.target.checked)
                        }
                      />

                      Limitlarni tekshirdim va qo‘shimcha
                      kredit xarajatlarini o‘chirdim.
                    </label>

                    <button
                      className="provider-primary"
                      disabled={busy || stale || !confirmed}
                      onClick={() => void run(
                        providerApi.confirmUsage
                      )}
                    >
                      Tasdiqlash
                    </button>
                  </>
                )}
              </div>
            </details>

            <button
              className="provider-disconnect"
              disabled={busy || stale}
              onClick={() => {
                if (window.confirm(
                  'Faol ChatGPT akkauntini uzasizmi?'
                )) {
                  void run(providerApi.disconnect);
                }
              }}
            >
              <LogOut size={16} />
              Akkauntni uzish
            </button>
          </>
        )}
      </article>

      <GoogleProvidersPanel />
    </section>
  );
}
