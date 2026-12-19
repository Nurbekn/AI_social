import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Check,
  Copy,
  MessageCircle,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Zap,
} from 'lucide-react';

import { BrandIcon } from '../../components/ui/BrandIcon';
import { notifyActiveBrandUpdated, useActiveBrand } from '../../hooks/useActiveBrand';
import { officeApi, type ChannelScanResponse } from '../../services/officeApi';
import { useChannelSetup } from './useChannelSetup';
import './channels.css';

function shortenId(id: string): string {
  if (id.length <= 18) return id;
  return `${id.slice(0, 10)}…${id.slice(-6)}`;
}

function FeatureChip({ label, active }: { label: string; active: boolean }) {
  return (
    <span className={`ch-feature-chip ${active ? 'is-active' : ''}`}>
      <span className="ch-chip-dot" aria-hidden="true" />
      {label}
    </span>
  );
}

export function ChannelsPage() {
  const { setup, loading, error, refresh } = useChannelSetup();
  const { brandId } = useActiveBrand();
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [scanUsername, setScanUsername] = useState('');
  const [scanning, setScanning] = useState(false);
  const [scanError, setScanError] = useState('');
  const [scanResult, setScanResult] = useState<ChannelScanResponse | null>(null);

  async function handleScanChannel() {
    if (!brandId) {
      setScanError('Avval brend profilini yarating.');
      return;
    }
    setScanning(true);
    setScanError('');
    try {
      const targetHandle = scanUsername.trim() || setup?.telegramStatus?.channelUsername || '';
      const res = await officeApi.scanChannel(brandId, targetHandle || undefined);
      setScanResult(res);
      notifyActiveBrandUpdated({
        id: res.brand.id,
        name: res.brand.name,
        language: res.brand.language,
      });
      refresh();
    } catch (err) {
      setScanError(
        err instanceof Error && err.message
          ? err.message
          : 'Kanalni skanerlab bo‘lmadi. Ommaviy @username kiriting.',
      );
    } finally {
      setScanning(false);
    }
  }

  async function copyId(value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(value);
      window.setTimeout(() => {
        setCopiedId((current) => (current === value ? null : current));
      }, 1500);
    } catch {
      /* clipboard may be unavailable */
    }
  }

  const tgTarget = setup?.targets?.telegram;
  const igTarget = setup?.targets?.instagram;
  const tgConfigured = Boolean(tgTarget?.targetId) && tgTarget?.tokenConfigured === true;
  const igConfigured = Boolean(igTarget?.targetId) && igTarget?.tokenConfigured === true;
  const configuredCount = (tgConfigured ? 1 : 0) + (igConfigured ? 1 : 0);

  const tgStatus = setup?.telegramStatus;
  const tgComm = setup?.telegramCommunity;
  const igComm = setup?.instagramCommunity;
  const diag = setup?.diagnostics;
  const policy = setup?.policy;

  const todayPrefix = (diag?.checkedAt ?? new Date().toISOString()).slice(0, 10);
  const todaySlots = diag?.nextSlots.filter((slot) => slot.scheduledAt.slice(0, 10) === todayPrefix) ?? [];
  const publishedToday = todaySlots.filter((slot) => slot.status === 'PUBLISHED').length;
  const dailyLimit = diag?.policy?.dailyPostLimit ?? policy?.dailyPostLimit ?? null;
  const nextUpcomingSlot = diag?.nextSlots.find(
    (slot) => slot.status === 'PLANNED' || slot.status === 'DUE' || slot.status === 'WAITING',
  );

  const modeLabel = !policy
    ? '—'
    : policy.emergencyStop
      ? 'Emergency Stop'
      : policy.mode === 'AUTONOMOUS' && policy.autoPublish
        ? 'Faol (Autonomous)'
        : policy.mode === 'AUTONOMOUS'
          ? 'Autonomous (pauzada)'
          : 'Copilot';

  const modeTone = !policy
    ? 'muted'
    : policy.emergencyStop
      ? 'danger'
      : policy.mode === 'AUTONOMOUS' && policy.autoPublish
        ? 'ok'
        : 'warn';

  const tgPillText = loading
    ? 'Yuklanmoqda…'
    : !tgTarget
      ? 'Noma’lum'
      : !tgTarget.tokenConfigured
        ? 'Token kerak'
        : !tgTarget.targetId
          ? 'Kanal tanlanmagan'
          : tgStatus?.channelUsername
            ? `Faol · @${tgStatus.channelUsername}`
            : tgStatus?.connected
              ? 'Faol'
              : 'Sozlangan';

  const igPillText = loading
    ? 'Yuklanmoqda…'
    : !igTarget
      ? 'Noma’lum'
      : !igTarget.tokenConfigured
        ? 'API kalit kerak'
        : !igTarget.targetId
          ? 'Hisob tanlanmagan'
          : 'Sozlangan';

  const blockerCount = diag?.blockers.length ?? 0;

  return (
    <section className="channels-page">
      <header className="channels-header">
        <div>
          <h1>Kanallar</h1>
          <p>Ijtimoiy tarmoqlaringiz ulanishi, avtomatik nashr va jonli holat.</p>
        </div>
        <button
          type="button"
          className="ch-btn ch-btn--ghost"
          disabled={loading}
          onClick={refresh}
        >
          <RefreshCw size={15} className={loading ? 'ch-spin' : ''} aria-hidden="true" />
          Yangilash
        </button>
      </header>

      {error && (
        <div role="alert" className="ch-alert">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {/* Top KPI Strip */}
      <div className="ch-kpi-strip">
        <article className="ch-kpi-card">
          <div className="ch-kpi-head">
            <span>Faol kanallar</span>
            <Radio size={15} aria-hidden="true" />
          </div>
          <div className="ch-kpi-value">
            <strong>{loading && !setup ? '—' : `${configuredCount} / 2`}</strong>
            {configuredCount > 0 && (
              <span className="ch-kpi-badge is-ok">Ulangan</span>
            )}
          </div>
          <small>Telegram va Instagram integratsiyalari</small>
        </article>

        <article className="ch-kpi-card">
          <div className="ch-kpi-head">
            <span>Bugungi nashrlar</span>
            <CalendarClock size={15} aria-hidden="true" />
          </div>
          <div className="ch-kpi-value">
            <strong>
              {loading && !diag
                ? '—'
                : dailyLimit !== null
                  ? `${publishedToday} / ${dailyLimit}`
                  : `${publishedToday}`}
            </strong>
          </div>
          <small>
            {nextUpcomingSlot
              ? `Keyingi slot: ${nextUpcomingSlot.platform} · ${nextUpcomingSlot.clock}`
              : 'Bugun rejalashtirilgan keyingi slot yo‘q'}
          </small>
        </article>

        <article className="ch-kpi-card">
          <div className="ch-kpi-head">
            <span>Avtomatik rejim</span>
            <Zap size={15} aria-hidden="true" />
          </div>
          <div className="ch-kpi-value">
            <strong className={`ch-mode-text is-${modeTone}`}>{modeLabel}</strong>
          </div>
          <small>
            {policy?.emergencyStop
              ? 'Barcha avtomatik nashrlar to‘xtatilgan'
              : policy?.autoPublish
                ? 'Jadval bo‘yicha avtomatik joylash yoqilgan'
                : 'Qo‘lda tasdiqlash orqali nashr qilinadi'}
          </small>
        </article>
      </div>

      {/* Platform Cards */}
      <div className="channels-grid">
        {/* Telegram Card */}
        <article className="channel-card">
          <div className="channel-card-top">
            <div className="channel-brand">
              <BrandIcon brand="telegram" size={40} />
              <div>
                <h2>Telegram</h2>
                <p>Kanal postlari, izohlar va bot</p>
              </div>
            </div>
            <span className={`ch-status-pill ${!loading && tgConfigured ? 'is-ok' : ''}`}>
              <i aria-hidden="true" />
              {tgPillText}
            </span>
          </div>

          <div className="channel-meta-box">
            {tgStatus?.channel ? (
              <div className="ch-meta-row">
                <span>Kanal nomi</span>
                <strong>{tgStatus.channel}</strong>
              </div>
            ) : (
              <div className="ch-meta-row">
                <span>Kanal</span>
                <strong>{tgConfigured ? 'Sozlangan' : 'Ulanmagan'}</strong>
              </div>
            )}
            {tgStatus?.bot && (
              <div className="ch-meta-row">
                <span>Bot</span>
                <strong>@{tgStatus.bot}</strong>
              </div>
            )}
            {tgTarget?.targetId && (
              <div className="ch-meta-row">
                <span>Kanal ID</span>
                <button
                  type="button"
                  className="ch-id-pill"
                  title="ID ni nusxalash"
                  onClick={() => void copyId(tgTarget.targetId!)}
                >
                  <code>{tgTarget.targetId}</code>
                  {copiedId === tgTarget.targetId ? (
                    <Check size={12} aria-hidden="true" />
                  ) : (
                    <Copy size={12} aria-hidden="true" />
                  )}
                </button>
              </div>
            )}
          </div>

          <div className="ch-features">
            <FeatureChip
              label="Avto-post"
              active={Boolean(policy?.autoPublish && !policy?.emergencyStop && (tgStatus?.canPublish ?? tgConfigured))}
            />
            <FeatureChip
              label="Discussion"
              active={Boolean(tgComm?.config.enabled)}
            />
            <FeatureChip
              label="Bot DM"
              active={Boolean(tgComm?.config.privateDM)}
            />
            <FeatureChip
              label="Secretary Mode"
              active={Boolean(tgComm?.config.secretaryMode && tgComm?.config.businessCanReply)}
            />
          </div>

          {tgComm?.lastError && (
            <p className="ch-inline-error" role="alert">
              <AlertTriangle size={13} aria-hidden="true" />
              {tgComm.lastError}
            </p>
          )}

          <div className="channel-card-actions">
            <Link className="ch-btn ch-btn--primary" to="/telegram?tab=connection">
              {tgConfigured ? 'Boshqarish' : 'Ulash'}
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <Link className="ch-btn ch-btn--ghost" to="/telegram?tab=overview">
              <Activity size={14} aria-hidden="true" />
              Holat
            </Link>
            <Link className="ch-btn ch-btn--ghost" to="/telegram?tab=community">
              <MessageCircle size={14} aria-hidden="true" />
              Izohlar
            </Link>
          </div>
        </article>

        {/* Instagram Card */}
        <article className="channel-card">
          <div className="channel-card-top">
            <div className="channel-brand">
              <BrandIcon brand="instagram" size={40} />
              <div>
                <h2>Instagram</h2>
                <p>Postlar, Reels va izohlar</p>
              </div>
            </div>
            <span className={`ch-status-pill ${!loading && igConfigured ? 'is-ok' : ''}`}>
              <i aria-hidden="true" />
              {igPillText}
            </span>
          </div>

          <div className="channel-meta-box">
            <div className="ch-meta-row">
              <span>Hisob holati</span>
              <strong>{igConfigured ? 'Zernio orqali ulangan' : 'Ulanmagan'}</strong>
            </div>
            {igTarget?.targetId && (
              <div className="ch-meta-row">
                <span>Hisob ID</span>
                <button
                  type="button"
                  className="ch-id-pill"
                  title={igTarget.targetId}
                  onClick={() => void copyId(igTarget.targetId!)}
                >
                  <code>{shortenId(igTarget.targetId)}</code>
                  {copiedId === igTarget.targetId ? (
                    <Check size={12} aria-hidden="true" />
                  ) : (
                    <Copy size={12} aria-hidden="true" />
                  )}
                </button>
              </div>
            )}
            {diag && (
              <div className="ch-meta-row">
                <span>Tayyor draftlar</span>
                <strong>
                  {diag.readyDrafts.instagram.eligible} / {diag.readyDrafts.instagram.totalUnpublished}
                </strong>
              </div>
            )}
          </div>

          <div className="ch-features">
            <FeatureChip
              label="Post/Reels"
              active={Boolean(igConfigured && policy?.autoPublish && !policy?.emergencyStop)}
            />
            <FeatureChip
              label="Izohlar"
              active={Boolean(igComm?.config.enabled)}
            />
          </div>

          {igComm?.lastError && (
            <p className="ch-inline-error" role="alert">
              <AlertTriangle size={13} aria-hidden="true" />
              {igComm.lastError}
            </p>
          )}

          <div className="channel-card-actions">
            <Link className="ch-btn ch-btn--primary" to="/instagram?tab=connection">
              {igConfigured ? 'Boshqarish' : 'Ulash'}
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
            <Link className="ch-btn ch-btn--ghost" to="/instagram?tab=overview">
              <Activity size={14} aria-hidden="true" />
              Holat
            </Link>
            <Link className="ch-btn ch-btn--ghost" to="/instagram?tab=community">
              <MessageCircle size={14} aria-hidden="true" />
              Izohlar
            </Link>
          </div>
        </article>
      </div>

      {/* Bottom Diagnostics Banner */}
      <section className={`ch-diag-banner ${policy?.emergencyStop || blockerCount > 0 ? 'has-warn' : 'is-ok'}`}>
        <span className="ch-diag-icon" aria-hidden="true">
          {policy?.emergencyStop || blockerCount > 0 ? (
            <ShieldAlert size={20} />
          ) : (
            <ShieldCheck size={20} />
          )}
        </span>
        <div className="ch-diag-body">
          <strong>Avtomatik nashr va diagnostika</strong>
          <p>
            {policy?.emergencyStop
              ? 'Emergency Stop faol — barcha avtomatik nashrlar to‘xtatilgan.'
              : blockerCount > 0
                ? `${blockerCount} ta cheklov aniqlandi: ${diag!.blockers.slice(0, 2).join(' · ')}`
                : diag
                  ? `Tizim avtomatik nashrga tayyor.${nextUpcomingSlot ? ` Keyingi slot: ${nextUpcomingSlot.platform} ${nextUpcomingSlot.clock} (${nextUpcomingSlot.status}).` : ''}`
                  : 'Diagnostika ma’lumotlari hozircha mavjud emas.'}
          </p>
          {diag && (
            <small>
              Telegram tayyor draftlar: {diag.readyDrafts.telegram.eligible} / {diag.readyDrafts.telegram.totalUnpublished} · Instagram: {diag.readyDrafts.instagram.eligible} / {diag.readyDrafts.instagram.totalUnpublished}
            </small>
          )}
        </div>
        <Link className="ch-btn ch-btn--ghost" to="/settings?section=automation">
          Ish rejimi
        </Link>
      </section>

      {/* Kanal DNA Skaneri (Auto-Adapt to Any Existing Telegram Channel) */}
      <section className="ch-dna-card" aria-label="Kanal DNA Skaneri">
        <div className="ch-dna-head">
          <div className="ch-dna-title">
            <span className="ch-dna-icon" aria-hidden="true">
              <Sparkles size={18} />
            </span>
            <div>
              <strong>Kanal DNA Skaneri (Avto-moslashish)</strong>
              <p>
                Istalgan ommaviy Telegram kanalini skanerlang — AI oxirgi postlardan mavzu, uslub, auditoriya va vizual yo‘nalishni avtomatik o‘rganadi.
              </p>
            </div>
          </div>
          <div className="ch-dna-form">
            <input
              type="text"
              className="ch-dna-input"
              placeholder={
                tgStatus?.channelUsername ? `@${tgStatus.channelUsername}` : 'Masalan: @futbol_uz'
              }
              aria-label="Telegram kanal username"
              value={scanUsername}
              disabled={scanning}
              onChange={(event) => setScanUsername(event.target.value)}
            />
            <button
              type="button"
              className="ch-dna-btn"
              disabled={scanning || !brandId}
              onClick={() => void handleScanChannel()}
            >
              <RefreshCw size={14} aria-hidden="true" className={scanning ? 'ch-spin' : undefined} />
              {scanning ? 'Skanerlanmoqda…' : 'Kanalni skanerlash (Avto-moslashish)'}
            </button>
          </div>
        </div>

        {scanError && (
          <p role="alert" className="ch-dna-error">
            {scanError}
          </p>
        )}

        {scanResult && (
          <div className="ch-dna-preview" role="status">
            <div className="ch-dna-preview-meta">
              <span>
                <strong>{scanResult.channel.title || scanResult.channel.username}</strong> ({scanResult.channel.username})
              </span>
              <small>
                {scanResult.channel.postsAnalyzed} ta post tahlil qilindi · Brendga qo‘llandi ✓
              </small>
            </div>
            <div className="ch-dna-grid">
              <div>
                <small>Yo‘nalish (Niche)</small>
                <strong>{scanResult.dna.niche}</strong>
              </div>
              <div>
                <small>Ohang (Tone)</small>
                <strong>{scanResult.dna.toneOfVoice}</strong>
              </div>
              <div>
                <small>Vizual uslub</small>
                <strong>{scanResult.dna.visualStyle}</strong>
              </div>
            </div>
            <div className="ch-dna-tags">
              {scanResult.dna.contentPillars.map((topic) => (
                <span key={topic} className="ch-dna-pill">
                  {topic}
                </span>
              ))}
              {scanResult.dna.defaultHashtags.map((tag) => (
                <span key={tag} className="ch-dna-pill ch-dna-pill--tag">
                  {tag}
                </span>
              ))}
            </div>
          </div>
        )}
      </section>
    </section>
  );
}
