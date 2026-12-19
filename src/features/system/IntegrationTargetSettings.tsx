/* eslint react-hooks/set-state-in-effect: off -- These effects synchronize request lifecycle state and server data. */
import { useEffect, useState, useRef } from 'react';
import {
  CheckCircle2,
  RefreshCw,
  Settings2,
  ArrowUpRight,
  CircleAlert,
  Link2,
} from 'lucide-react';

import { apiRequest } from '../../services/apiClient';
import { BrandIcon } from '../../components/ui/BrandIcon';

type Platform = 'telegram' | 'instagram';

type Targets = Record<Platform, {
  targetId: string | null;
  tokenConfigured: boolean;
}>;

type Account = {
  id: string;
  username: string;
  active: boolean;
};

type ConnectionStatus = {
  connected: boolean;
  publishingEnabled: boolean;
  channel?: string;
  channelId?: string;
  channelUsername?: string | null;
  canPublish?: boolean;
  bot?: string;
  account?: Account;
  accounts?: Account[];
};

type Props = {
  platform?: Platform;
  onSaved: () => void;
  onConnectionChange?: (
    platform: Platform,
    ready: boolean
  ) => void;
};

type Connection = {
  target: Targets[Platform];
  status?: ConnectionStatus;
  bot?: string;
  warning?: string;
};

async function readConnection(
  platform: Platform,
  signal?: AbortSignal,
): Promise<Connection> {
  const targets = await apiRequest<Targets>(
    '/api/publishing/targets',
    'GET', 15000, undefined, 'json', signal,
  );

  const target = targets[platform];
  const result: Connection = { target };

  if (!target.tokenConfigured) return result;

  if (target.targetId || platform === 'instagram') {
    try {
      result.status = await apiRequest<ConnectionStatus>(
        `/api/publishing/${platform}/status`,
        'GET', 100000, undefined, 'json', signal,
      );
    } catch {
      result.warning =
        'Ulanishni tekshirib bo‘lmadi. Qayta urinib ko‘ring.';
    }
  }

  if (platform === 'telegram') {
    result.bot = result.status?.bot;

    if (!result.bot && !signal?.aborted) {
      try {
        const bot = await apiRequest<{ username: string }>(
          '/api/publishing/telegram/bot',
          'GET', 15000, undefined, 'json', signal,
        );

        result.bot = bot.username;
      } catch {
        // Manual bot setup remains available.
      }
    }
  }

  return result;
}

function isReady(
  platform: Platform,
  connection?: Connection,
) {
  const target = connection?.target;
  const status = connection?.status;

  if (
    !target?.tokenConfigured ||
    !target.targetId ||
    !status?.connected
  ) return false;

  return platform === 'telegram'
    ? status.channelId === target.targetId &&
        status.canPublish === true
    : status.account?.id === target.targetId &&
        status.account?.active === true;
}

export function IntegrationTargetSettings(props: Props) {
  const platforms: Platform[] = props.platform
    ? [props.platform]
    : ['telegram', 'instagram'];

  return (
    <div className="connection-stack">
      {platforms.map(platform => (
        <ConnectionCard
          key={platform}
          {...props}
          platform={platform}
        />
      ))}
    </div>
  );
}

function ConnectionCard({
  platform,
  onSaved,
  onConnectionChange,
}: Props & { platform: Platform }) {
  const [connection, setConnection] =
    useState<Connection>();

  const [value, setValue] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');

  const lock = useRef(false);

  const telegram = platform === 'telegram';
  const name = telegram ? 'Telegram' : 'Instagram';

  const ready = isReady(platform, connection);
  const target = connection?.target;
  const status = connection?.status;
  const accounts = status?.accounts ?? [];

  useEffect(() => {
    const controller = new AbortController();

    setBusy(true);

    readConnection(platform, controller.signal)
      .then(data => {
        if (controller.signal.aborted) return;

        setConnection(data);

        if (platform === 'instagram') {
          setValue(data.target.targetId ?? '');
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) {
          setError('Sozlamalarni yuklab bo‘lmadi.');
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setBusy(false);
      });

    return () => controller.abort();
  }, [platform]);

  useEffect(() => {
    onConnectionChange?.(
      platform,
      ready && !busy && !editing,
    );
  }, [
    platform,
    ready,
    busy,
    editing,
    onConnectionChange,
  ]);

  async function run(save = false) {
    if (lock.current || busy) return;

    lock.current = true;
    setBusy(true);
    setError('');

    // Old verified state is invalid until rechecked.
    setConnection(undefined);

    try {
      if (save) {
        await apiRequest<Targets>(
          '/api/publishing/targets',
          'PATCH', 120000,
          { platform, targetId: value.trim() },
        );
      }

      const result = await readConnection(platform);

      setConnection(result);

      if (platform === 'instagram') {
        setValue(result.target.targetId ?? '');
      }

      if (save && isReady(platform, result)) {
        setEditing(false);
        onSaved();
      } else if (save) {
        setError(
          'Sozlama saqlandi, lekin ulanishni ' +
          'tasdiqlab bo‘lmadi.',
        );
      }
    } catch (failure) {
      setError(
        failure instanceof Error
          ? failure.message
          : 'Amalni bajarib bo‘lmadi.',
      );
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const title = telegram
    ? status?.channel
    : status?.account?.username;

  const username = telegram
    ? status?.channelUsername
    : status?.account?.username;

  const showForm =
    !!target?.tokenConfigured &&
    (editing || !target.targetId);

  return (
    <article className="dynamic-connection"
      data-platform={platform}>

      <header className="dynamic-connection-header">
        <BrandIcon brand={platform} size={42} />

        <div className="dynamic-connection-info">
          <h3>{name}</h3>
          <p>
            {telegram
              ? 'Kanal va bot boshqaruvi'
              : 'Postlar, Reels va carousel'}
          </p>
        </div>

        <span className="dynamic-connection-status"
          data-ready={ready && !busy}>
          <i />
          {busy ? 'Tekshirilmoqda'
            : ready ? 'Ulangan'
            : target?.targetId
              ? 'Tekshirish kerak'
              : 'Ulanmagan'}
        </span>
      </header>

      {(error || connection?.warning) && (
        <div className="dynamic-connection-notice"
          role="alert">
          <CircleAlert size={18} />
          <span>{error || connection?.warning}</span>
        </div>
      )}

      {busy && (
        <div className="connection-loading">
          <RefreshCw size={19}
            className="connection-spin" />
          Ulanish tekshirilmoqda...
        </div>
      )}

      {!busy && !target && (
        <button className="settings-button"
          onClick={() => void run()}>
          <RefreshCw size={17} />
          Qayta tekshirish
        </button>
      )}

      {!busy && target && !target.tokenConfigured && (
        <details className="connection-help" open>
          <summary>Ulanishni sozlash</summary>

          {telegram ? (
            <>
              <p>Telegramda BotFather orqali bot yarating.</p>

              <a href="https://t.me/BotFather"
                target="_blank"
                rel="noopener noreferrer">
                BotFather'ni ochish
                <ArrowUpRight size={15} />
              </a>

              <p>
                Bot tokenini backend/.env faylidagi
                TELEGRAM_BOT_TOKEN qiymatiga kiriting.
              </p>
            </>
          ) : (
            <p>
              Instagram akkauntingizni Zernio'ga ulang
              va backend/.env faylida ZERNIO_API_KEY
              qiymatini sozlang.
            </p>
          )}

          <small>
            Servisni qayta ishga tushirib,
            ulanishni tekshiring.
          </small>

          <button className="settings-button"
            onClick={() => void run()}>
            <RefreshCw size={17} />
            Tekshirish
          </button>
        </details>
      )}

      {!busy && ready && !editing && (
        <>
          <div className="connected-account">
            <div className="connected-avatar">
              {(title ?? name).charAt(0).toUpperCase()}
            </div>

            <div className="dynamic-connection-info">
              <strong>{title ?? name}</strong>
              <p>{username ? `@${username}` : 'Ulangan kanal'}</p>
            </div>

            <CheckCircle2 size={22} />
          </div>

          <div className="connection-permissions">
            <CheckCircle2 size={16} />
            {telegram
              ? 'Botda kanalga post joylash huquqi bor'
              : 'Zernio akkaunti faol'}
          </div>

          <small>
            Nashr integratsiyasi: {
              status?.publishingEnabled
                ? 'Yoqilgan'
                : 'O‘chirilgan'
            }
          </small>
        </>
      )}

      {!busy && target?.targetId && !editing && (
        <div className="connection-actions">
          <button className="settings-button"
            onClick={() => {
              setEditing(true);
              if (telegram) setValue('');
            }}>
            <Settings2 size={16} />
            O‘zgartirish
          </button>

          <button className="settings-button"
            onClick={() => void run()}>
            <RefreshCw size={16} />
            Tekshirish
          </button>
        </div>
      )}

      {!busy && showForm && (
        <div className="dynamic-connection-form">
          {telegram ? (
            <>
              <h4>Botni kanalga qo‘shing</h4>

              {connection?.bot && (
                <a className="telegram-connect-button"
                  href={
                    `https://t.me/${connection.bot}` +
                    '?startchannel&admin=post_messages'
                  }
                  target="_blank"
                  rel="noopener noreferrer">
                  Telegram orqali qo‘shish
                  <ArrowUpRight size={16} />
                </a>
              )}

              <small>
                Botni kanalga administrator qilib qo‘shing
                va post joylash huquqini bering.
              </small>

              <label>Kanal nomi yoki havolasi</label>

              <input
                className="settings-input"
                placeholder="@kanal_nomi"
                value={value}
                onChange={e => setValue(e.target.value)}
              />

              <details className="connection-help">
                <summary>Kanalim yopiq bo‘lsa-chi?</summary>
                <p>
                  Kanaldagi biror post havolasini
                  nusxalab, yuqoriga joylashtiring.
                </p>
              </details>
            </>
          ) : (
            <>
              <h4>Instagram akkauntingizni tanlang</h4>

              {accounts.map(account => (
                <button type="button"
                  key={account.id}
                  className="instagram-account-choice"
                  data-selected={value === account.id}
                  aria-pressed={value === account.id}
                  disabled={!account.active}
                  onClick={() => setValue(account.id)}>

                  <BrandIcon brand="instagram" size={29} />

                  <div className="dynamic-connection-info">
                    <strong>@{account.username}</strong>
                    <small>
                      {account.active ? 'Faol' : 'Faol emas'}
                    </small>
                  </div>

                  {value === account.id &&
                    <CheckCircle2 size={19} />}
                </button>
              ))}

              {!accounts.length && (
                <p>Zernio'da faol akkaunt topilmadi.</p>
              )}

              <button className="settings-button"
                onClick={() => void run()}>
                <RefreshCw size={16} />
                Akkauntlarni yangilash
              </button>
            </>
          )}

          <button
            className="settings-button settings-primary"
            disabled={busy || (
              telegram
                ? !value.trim()
                : !accounts.some(
                    a => a.id === value && a.active
                  )
            )}
            onClick={() => void run(true)}>
            <Link2 size={18} />
            {name === 'Telegram'
              ? 'Kanalni ulash'
              : 'Akkauntni ulash'}
          </button>

          {editing && (
            <button className="settings-button"
              onClick={() => {
                setEditing(false);
                setValue(target?.targetId ?? '');
              }}>
              Bekor qilish
            </button>
          )}
        </div>
      )}
    </article>
  );
}
