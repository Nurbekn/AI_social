import { AudienceDashboard } from './AudienceDashboard';
import { AnalyticsTabs } from './AnalyticsTabs';
import { Fragment, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  BarChart3,
  Check,
  Clock,
  ExternalLink,
  Eye,
  Heart,
  Info,
  MessageCircle,
  Orbit,
  Pencil,
  RefreshCw,
  Search,
  Users,
  X,
} from 'lucide-react';
import { BrandIcon } from '../../components/ui/BrandIcon';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { useOwnerSession } from '../../services/apiClient';
import { getGrowthReport, growthApi } from '../../services/growthApi';
import { officeApi } from '../../services/officeApi';
import { useAtlasDraftStore } from '../atlas/useAtlasDraftStore';
import { formatUzDashDate, formatUzDashDateTime } from '../studio/studioFormat';
import type {
  CommunityOverview,
  GrowthPeriod,
  GrowthPlatform,
  GrowthReport,
  PostPerformance,
} from './growth.types';
import './growth.css';

const metricNames = [
  'views',
  'reach',
  'reactions',
  'comments',
  'shares',
  'saves',
  'videoViews',
  'watchSeconds',
  'retentionPercent',
  'profileInteractions',
] as const;

const metricLabels: Record<(typeof metricNames)[number], string> = {
  views: 'Ko‘rishlar',
  reach: 'Qamrov',
  reactions: 'Reaksiyalar',
  comments: 'Izohlar',
  shares: 'Ulashishlar',
  saves: 'Saqlashlar',
  videoViews: 'Video ko‘rishlar',
  watchSeconds: 'Ko‘rish vaqti (s)',
  retentionPercent: 'Ushlab qolish (%)',
  profileInteractions: 'Profil amallari',
};

const formatLabels: Record<string, string> = {
  text: 'Matn',
  image: 'Rasm',
  carousel: 'Karusel',
  video: 'Video',
  reels: 'Reels',
  reel: 'Reels',
};

const CHANNEL_STORAGE_KEY = 'aios.growth.channel';

function readSavedChannel(): GrowthPlatform {
  try {
    return localStorage.getItem(CHANNEL_STORAGE_KEY) === 'instagram' ? 'instagram' : 'telegram';
  } catch {
    return 'telegram';
  }
}

const formatNumber = (value: number | null) =>
  value === null ? '—' : value.toLocaleString('en-US', { maximumFractionDigits: 2 }).replace(/,/g, ' ');

const formatShortDate = (value: string, tz = 'Asia/Tashkent') => formatUzDashDate(value, tz);
const formatDate = (value: string, tz = 'Asia/Tashkent') => formatUzDashDateTime(value, tz);
const timestamp = (value: FormDataEntryValue | null) => new Date(String(value)).toISOString();

function sumMetric(values: Array<number | null>): number | null {
  let total = 0;
  let count = 0;
  for (const val of values) {
    if (val !== null) {
      total += val;
      count++;
    }
  }
  return count > 0 ? total : null;
}

export function GrowthPage() {
  const navigate = useNavigate();
  const authorized = useOwnerSession();
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [brandId, setBrand] = useState('');
  const [platform, setPlatform] = useState<GrowthPlatform>(readSavedChannel);
  const [period, setPeriod] = useState<GrowthPeriod>(30);
  const [topic, setTopic] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [noticeDismissed, setNoticeDismissed] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [syncBanner, setSyncBanner] = useState<{ tone: 'ok' | 'warn'; text: string } | null>(null);
  const [editingPostId, setEditingPostId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'overview' | 'posts' | 'strategy'>('overview');
  const [data, setData] = useState<{
    key: string;
    report: GrowthReport;
    community: CommunityOverview | null;
  }>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const key = JSON.stringify([brandId, platform, period, topic, refresh]);
  const newConversation = useAtlasDraftStore((state) => state.newConversation);
  const appendPrompt = useAtlasDraftStore((state) => state.appendPrompt);

  function selectChannel(next: GrowthPlatform) {
    setPlatform(next);
    setEditingPostId(null);
    setSyncBanner(null);
    try {
      localStorage.setItem(CHANNEL_STORAGE_KEY, next);
    } catch {
      /* ignore storage restrictions */
    }
  }

  useEffect(() => {
    if (!authorized) return;
    let active = true;
    officeApi
      .brands()
      .then((items) => {
        if (active) setBrands(items);
      })
      .catch((reason: unknown) => {
        if (active) setError(String(reason));
      });
    return () => {
      active = false;
    };
  }, [authorized]);

  useEffect(() => {
    if (!authorized) return;
    const controller = new AbortController();
    Promise.all([
      getGrowthReport(period, { brandId, platform, topic }, controller.signal),
      brandId ? growthApi.community(brandId, controller.signal) : Promise.resolve(null),
    ])
      .then(([report, community]) => {
        if (!controller.signal.aborted) {
          setData({ key, report, community });
          if (report.lastSyncedAt) setLastSyncedAt(report.lastSyncedAt);
        }
      })
      .catch((reason: unknown) => {
        if (!controller.signal.aborted) setError(String(reason));
      });
    return () => controller.abort();
  }, [authorized, brandId, platform, period, topic, key]);

  async function handleSync() {
    setSyncing(true);
    setError('');
    setSyncBanner(null);
    try {
      const res = await growthApi.sync({
        platform,
        ...(brandId ? { brandId } : {}),
      });
      setLastSyncedAt(res.syncedAt);
      if (platform === 'telegram') {
        const parts: string[] = [];
        if (res.telegram.subscribers !== null) {
          parts.push(`${formatNumber(res.telegram.subscribers)} obunachi`);
        }
        parts.push(`${res.telegram.postsUpdated} / ${res.telegram.postsChecked} ta post yangilandi`);
        setSyncBanner({
          tone: res.telegram.warning ? 'warn' : 'ok',
          text: res.telegram.warning
            ? `${parts.join(' · ')} — ${res.telegram.warning}`
            : `Telegram statistikasi yangilandi: ${parts.join(' · ')}.`,
        });
      } else {
        const parts: string[] = [];
        if (res.instagram.reelsBackfilled > 0) {
          parts.push(`${res.instagram.reelsBackfilled} ta Reel qo‘shildi`);
        }
        parts.push(`${res.instagram.postsUpdated} / ${res.instagram.postsChecked} ta post yangilandi`);
        setSyncBanner({
          tone: res.instagram.warning ? 'warn' : 'ok',
          text: res.instagram.warning
            ? `${parts.join(' · ')} — ${res.instagram.warning}`
            : `Instagram statistikasi yangilandi: ${parts.join(' · ')}.`,
        });
      }
      setRefresh((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Statistikani yangilashda xatolik yuz berdi');
    } finally {
      setSyncing(false);
    }
  }

  async function saveQuickMetrics(post: PostPerformance, values: FormData) {
    const fields = ['views', 'reach', 'reactions', 'comments', 'shares'] as const;
    const payload: Record<string, unknown> = {
      draftId: post.draftId,
      publicationId: post.id,
      platform: post.platform,
      provenance: 'Qo‘lda kiritildi (Tahlil)',
      capturedAt: new Date().toISOString(),
    };
    let hasValue = false;
    for (const field of fields) {
      const raw = values.get(field);
      if (typeof raw === 'string' && raw.trim() !== '') {
        const num = Number(raw);
        if (Number.isFinite(num) && num >= 0) {
          payload[field] = Math.round(num);
          hasValue = true;
        }
      }
    }
    if (!hasValue) {
      setError('Kamida bitta ko‘rsatkich kiriting.');
      return;
    }
    await write('/metrics', payload);
    setEditingPostId(null);
  }

  async function write(path: string, body?: unknown, method: 'POST' | 'PATCH' = 'POST') {
    setBusy(true);
    setError('');
    try {
      await growthApi.write(path, body, method);
      setRefresh((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'So‘rov bajarilmadi');
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>, handler: (values: FormData) => void) {
    event.preventDefault();
    try {
      handler(new FormData(event.currentTarget));
    } catch {
      setError('To‘g‘ri sana va vaqt kiriting.');
    }
  }

  function askAtlas(prompt: string) {
    newConversation();
    appendPrompt(prompt);
    navigate('/');
  }

  if (!authorized) {
    return (
      <section className="growth-page">
        <Link to="/settings">Davom etish uchun ish maydoniga ulaning</Link>
      </section>
    );
  }

  const report = data?.key === key ? data.report : undefined;
  const community = data?.key === key ? data.community : undefined;
  const posts = report?.posts ?? [];
  const measuredCount = report?.measuredPosts ?? 0;
  const tz = report?.timezone || 'Asia/Tashkent';

  const totalViews = sumMetric(posts.map((p) => p.views));
  const totalReactions = sumMetric(posts.map((p) => p.reactions));
  const totalComments = sumMetric(posts.map((p) => p.comments));
  const maxViews = Math.max(0, ...posts.map((p) => p.views ?? 0));
  const latestSubscribers = report?.audience?.[0]?.followers ?? null;
  const syncedLabel = lastSyncedAt ? formatUzDashDateTime(lastSyncedAt, tz) : null;

  const accountSeries = new Map<string, GrowthReport['audience']>();
  for (const item of report?.audience ?? []) {
    const series = item.account + ' · ' + item.source;
    const group = accountSeries.get(series) ?? [];
    group.push(item);
    accountSeries.set(series, group);
  }

  return (
    <section className="growth-page">
      <header className="growth-header">
        <div className="growth-header-left">
          <h1>O‘sish tahlili</h1>
          <AnalyticsTabs />
        </div>
        <div className="gr-header-actions">
          <button
            type="button"
            className={`gr-sync-btn ${syncing ? 'is-syncing' : ''}`}
            disabled={syncing || busy}
            onClick={() => void handleSync()}
          >
            <RefreshCw size={15} aria-hidden="true" className={syncing ? 'gr-spin' : undefined} />
            {syncing ? 'Yangilanmoqda…' : 'Statistikani yangilash'}
          </button>
          <button
            type="button"
            className="gr-atlas-btn"
            disabled={!brandId && !posts.length}
            title={brandId ? 'Atlas bilan o‘sish tahlilini ko‘rish' : 'Tahlil uchun brend tanlang'}
            onClick={() =>
              askAtlas(
                brandId
                  ? `Show growth report for ${brandId}`
                  : 'Oxirgi nashrlar samaradorligini tahlil qilib ber.',
              )
            }
          >
            <Orbit size={16} aria-hidden="true" />
            Atlas tahlili
          </button>
        </div>
      </header>

      {/* Top-level Channel Switcher (matching Kontent studiyasi) + Last Synced */}
      <div className="gr-channel-row">
        <div
          className="gr-channel-switch"
          data-active={platform}
          role="tablist"
          aria-label="Kanalni tanlash"
        >
          <button
            type="button"
            role="tab"
            className="gr-channel-pill gr-channel-pill--telegram"
            aria-selected={platform === 'telegram'}
            onClick={() => selectChannel('telegram')}
          >
            <BrandIcon brand="telegram" size={18} />
            <span>Telegram</span>
          </button>
          <button
            type="button"
            role="tab"
            className="gr-channel-pill gr-channel-pill--instagram"
            aria-selected={platform === 'instagram'}
            onClick={() => selectChannel('instagram')}
          >
            <BrandIcon brand="instagram" size={18} />
            <span>Instagram</span>
          </button>
        </div>

        <div className="gr-sync-meta" aria-live="polite">
          <Clock size={13} aria-hidden="true" />
          <span>
            {syncedLabel ? `Oxirgi yangilanish: ${syncedLabel}` : 'Avtomatik yangilanish tayyor'}
          </span>
        </div>
      </div>

      {/* Single clean horizontal filter toolbar */}
      <div className="gr-filter-bar" role="region" aria-label="Filtrlar">
        {brands.length > 1 && (
          <select
            className="gr-control"
            aria-label="Brend"
            value={brandId}
            onChange={(event) => setBrand(event.target.value)}
          >
            <option value="">Barcha brendlar</option>
            {brands.map((brand) => (
              <option key={brand.id} value={brand.id}>
                {brand.name}
              </option>
            ))}
          </select>
        )}

        <select
          className="gr-control"
          aria-label="Davr"
          value={period}
          onChange={(event) => setPeriod(Number(event.target.value) as GrowthPeriod)}
        >
          <option value="7">7 kun</option>
          <option value="30">30 kun</option>
          <option value="90">90 kun</option>
        </select>

        <label className="gr-search-wrap">
          <Search size={14} aria-hidden="true" />
          <input
            type="search"
            className="gr-search-input"
            placeholder="Mavzu bo‘yicha qidirish..."
            aria-label="Mavzu bo‘yicha qidirish"
            value={topic}
            onChange={(event) => setTopic(event.target.value)}
          />
        </label>
      </div>

      {syncBanner && (
        <div
          className={`gr-sync-banner ${syncBanner.tone === 'warn' ? 'is-warn' : 'is-ok'}`}
          role="status"
        >
          {syncBanner.tone === 'warn' ? (
            <Info size={15} aria-hidden="true" />
          ) : (
            <Check size={15} aria-hidden="true" />
          )}
          <span>{syncBanner.text}</span>
          <button
            type="button"
            aria-label="Xabarni yopish"
            onClick={() => setSyncBanner(null)}
          >
            <X size={14} />
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="gr-error">
          {error}
        </p>
      )}
      {!report && !error && (
        <p role="status" className="gr-loading">
          Ma’lumotlar yuklanmoqda…
        </p>
      )}

      {report && (
        <>
          {/* Top 4 KPI summary cards with subtle colorful dark accents */}
          <div className="gr-kpi-grid">
            <article className="gr-kpi-card gr-kpi-card--sky">
              <div className="gr-kpi-head">
                <span>{latestSubscribers !== null ? 'Obunachilar' : 'Jami nashrlar'}</span>
                <span className="gr-kpi-icon gr-kpi-icon--sky">
                  {latestSubscribers !== null ? (
                    <Users size={15} aria-hidden="true" />
                  ) : (
                    <BarChart3 size={15} aria-hidden="true" />
                  )}
                </span>
              </div>
              <strong>
                {latestSubscribers !== null ? formatNumber(latestSubscribers) : posts.length}
              </strong>
              <small>
                {latestSubscribers !== null
                  ? `${posts.length} ta nashr · oxirgi ${period} kun`
                  : `Oxirgi ${period} kun ichida`}
              </small>
            </article>

            <article className="gr-kpi-card gr-kpi-card--violet">
              <div className="gr-kpi-head">
                <span>Ko‘rishlar</span>
                <span className="gr-kpi-icon gr-kpi-icon--violet">
                  <Eye size={15} aria-hidden="true" />
                </span>
              </div>
              <strong>{formatNumber(totalViews)}</strong>
              <small>{totalViews === null ? 'Kutilmoqda' : `${measuredCount} ta nashrdan`}</small>
            </article>

            <article className="gr-kpi-card gr-kpi-card--emerald">
              <div className="gr-kpi-head">
                <span>Reaksiyalar</span>
                <span className="gr-kpi-icon gr-kpi-icon--emerald">
                  <Heart size={15} aria-hidden="true" />
                </span>
              </div>
              <strong>{formatNumber(totalReactions)}</strong>
              <small>{totalReactions === null ? 'Kutilmoqda' : `${measuredCount} ta nashrdan`}</small>
            </article>

            <article className="gr-kpi-card gr-kpi-card--amber">
              <div className="gr-kpi-head">
                <span>Izohlar</span>
                <span className="gr-kpi-icon gr-kpi-icon--amber">
                  <MessageCircle size={15} aria-hidden="true" />
                </span>
              </div>
              <strong>{formatNumber(totalComments)}</strong>
              <small>{totalComments === null ? 'Kutilmoqda' : `${measuredCount} ta nashrdan`}</small>
            </article>
          </div>

          {posts.length > 0 && measuredCount === 0 && !noticeDismissed && (
            <div className="gr-info-notice" role="status">
              <Info size={16} aria-hidden="true" />
              <span>
                Hozircha {posts.length} ta nashr uchun statistika hali yig‘ilmagan. Yuqoridagi «Statistikani yangilash» tugmasini bosing yoki har bir qator yonidan qo‘lda kiriting.
              </span>
              <button
                type="button"
                aria-label="Xabarni yopish"
                onClick={() => setNoticeDismissed(true)}
              >
                <X size={14} />
              </button>
            </div>
          )}

          {/* 3-Tab Switcher below KPI cards */}
          <div className="gr-section-tabs" role="tablist" aria-label="Tahlil bo‘limlari">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'overview'}
              className={`gr-section-tab${activeTab === 'overview' ? ' is-active' : ''}`}
              onClick={() => setActiveTab('overview')}
            >
              Umumiy
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'posts'}
              className={`gr-section-tab${activeTab === 'posts' ? ' is-active' : ''}`}
              onClick={() => setActiveTab('posts')}
            >
              Postlar ({posts.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'strategy'}
              className={`gr-section-tab${activeTab === 'strategy' ? ' is-active' : ''}`}
              onClick={() => setActiveTab('strategy')}
            >
              Strategiya
            </button>
          </div>

          {/* Tab 2: Postlar -> Nashrlar samaradorligi table */}
          {activeTab === 'posts' && (
          <Card className="gr-card">
            <div className="gr-card-head">
              <h2>Nashrlar samaradorligi</h2>
              <small>
                {measuredCount > 0
                  ? `${measuredCount} / ${posts.length} ta o‘lchangan`
                  : `${posts.length} ta nashr`}
              </small>
            </div>

            {!posts.length ? (
              <p className="gr-empty-text">
                {platform === 'instagram'
                  ? 'Tanlangan davrda Instagram postlari yoki Reels topilmadi. «Statistikani yangilash» tugmasi orqali joylangan Reels’larni tekshiring.'
                  : 'Tanlangan davr va filtrlar bo‘yicha nashrlar topilmadi.'}
              </p>
            ) : (
              <div className="gr-table-wrap">
                <table className="gr-table">
                  <thead>
                    <tr>
                      <th className="gr-col-title">Nashr mavzusi</th>
                      <th className="gr-col-status">Holat</th>
                      <th className="gr-col-num">Ko‘rish</th>
                      <th className="gr-col-num">Reaksiya</th>
                      <th className="gr-col-num">Izoh</th>
                      <th className="gr-col-num">Ulashish</th>
                      <th className="gr-col-act" aria-label="Qo‘lda kiritish" />
                    </tr>
                  </thead>
                  <tbody>
                    {posts.map((post) => {
                      const measured = Boolean(post.capturedAt);
                      const fmt = formatLabels[post.format.toLowerCase()] ?? post.format;
                      const isEditing = editingPostId === post.id;
                      return (
                        <Fragment key={post.id}>
                          <tr>
                            <td className="gr-col-title">
                              <div className="gr-post-title" title={post.title}>
                                {post.title}
                              </div>
                              <div className="gr-post-meta">
                                <span className="gr-meta-pill">{fmt}</span>
                                <span>{formatShortDate(post.publishedAt, tz)}</span>
                              </div>
                            </td>
                            <td className="gr-col-status">
                              <span className={`gr-status-badge ${measured ? 'is-ok' : ''}`}>
                                {measured ? 'O‘lchangan' : 'Kutilmoqda'}
                              </span>
                            </td>
                            <td className="gr-col-num">
                              <div className="gr-views-cell">
                                <span>{formatNumber(post.views)}</span>
                                {post.views !== null && maxViews > 0 && (
                                  <div className="gr-views-track" aria-hidden="true">
                                    <div
                                      className="gr-views-fill"
                                      style={{
                                        width: `${Math.max(8, Math.round((post.views / maxViews) * 100))}%`,
                                      }}
                                    />
                                  </div>
                                )}
                              </div>
                            </td>
                            <td className="gr-col-num">{formatNumber(post.reactions)}</td>
                            <td className="gr-col-num">{formatNumber(post.comments)}</td>
                            <td className="gr-col-num">{formatNumber(post.shares)}</td>
                            <td className="gr-col-act">
                              <div className="gr-row-actions">
                                {post.liveUrl && (
                                  <a
                                    href={post.liveUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="gr-row-link-btn"
                                    title={
                                      post.platform === 'instagram'
                                        ? 'Instagramda ochish'
                                        : 'Telegramda ochish'
                                    }
                                    aria-label={
                                      post.platform === 'instagram'
                                        ? 'Instagramda ochish'
                                        : 'Telegramda ochish'
                                    }
                                  >
                                    <ExternalLink size={13} aria-hidden="true" />
                                  </a>
                                )}
                                <button
                                  type="button"
                                  className={`gr-row-edit-btn ${isEditing ? 'is-active' : ''}`}
                                  title="Statistikani qo‘lda kiritish"
                                  aria-label="Statistikani qo‘lda kiritish"
                                  onClick={() => setEditingPostId(isEditing ? null : post.id)}
                                >
                                  <Pencil size={13} aria-hidden="true" />
                                </button>
                              </div>
                            </td>
                          </tr>
                          {isEditing && (
                            <tr className="gr-quick-edit-row">
                              <td colSpan={7}>
                                <form
                                  className="gr-quick-form"
                                  onSubmit={(event) => {
                                    event.preventDefault();
                                    void saveQuickMetrics(post, new FormData(event.currentTarget));
                                  }}
                                >
                                  <label>
                                    Ko‘rish
                                    <input
                                      name="views"
                                      type="number"
                                      min="0"
                                      defaultValue={post.views ?? ''}
                                      placeholder="0"
                                    />
                                  </label>
                                  {post.platform === 'instagram' && (
                                    <label>
                                      Qamrov
                                      <input
                                        name="reach"
                                        type="number"
                                        min="0"
                                        defaultValue={post.reach ?? ''}
                                        placeholder="0"
                                      />
                                    </label>
                                  )}
                                  <label>
                                    Reaksiya
                                    <input
                                      name="reactions"
                                      type="number"
                                      min="0"
                                      defaultValue={post.reactions ?? ''}
                                      placeholder="0"
                                    />
                                  </label>
                                  <label>
                                    Izoh
                                    <input
                                      name="comments"
                                      type="number"
                                      min="0"
                                      defaultValue={post.comments ?? ''}
                                      placeholder="0"
                                    />
                                  </label>
                                  <label>
                                    Ulashish
                                    <input
                                      name="shares"
                                      type="number"
                                      min="0"
                                      defaultValue={post.shares ?? ''}
                                      placeholder="0"
                                    />
                                  </label>
                                  <div className="gr-quick-actions">
                                    <Button type="submit" disabled={busy}>
                                      Saqlash
                                    </Button>
                                    <Button
                                      type="button"
                                      variant="ghost"
                                      onClick={() => setEditingPostId(null)}
                                    >
                                      Bekor
                                    </Button>
                                  </div>
                                </form>
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            <small className="gr-footnote">
              «—» — ko‘rsatkich hali mavjud emas. Qiymatlar har xil kuzatuv vaqtida yig‘ilgan bo‘lishi mumkin.
            </small>

            {report.cohorts.length > 0 && (
              <details className="gr-details">
                <summary>Taqqoslanadigan guruhlar ({report.cohorts.length})</summary>
                <p>
                  Har 100 ko‘rishga o‘rtacha reaksiya, izoh va ulashishlar. Vaqt mintaqasi: {report.timezone}.
                </p>
                <ul>
                  {report.cohorts.map((item) => (
                    <li key={JSON.stringify(item)}>
                      {item.dimension} · {item.label} · {item.source} · {item.ageDay + 1}-kun · n={item.sample} · {formatNumber(item.interactionsPer100Views)}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </Card>
          )}
        </>
      )}

      {activeTab === 'overview' && brandId && (
        <Card className="gr-card">
          <h2>Auditoriya o‘sishi</h2>
          {!accountSeries.size && (
            <p className="gr-empty-text">Ushbu davrda auditoriya qaydlari mavjud emas.</p>
          )}
          {[...accountSeries].map(([series, entries]) => {
            const latest = entries[0];
            const oldest = entries.at(-1)!;
            return (
              <div key={series} className="gr-series">
                <strong>{series}</strong>
                <p>
                  {formatNumber(latest.followers)} obunachi
                  {entries.length > 1
                    ? ` · O‘zgarish: ${latest.followers - oldest.followers >= 0 ? '+' : ''}${latest.followers - oldest.followers} (${formatDate(oldest.capturedAt, tz)} dan)`
                    : ' · Bitta kuzatuv'}
                </p>
                {entries.slice(0, 12).map((item) => (
                  <div key={item.id} className="gr-series-row">
                    <time>{formatDate(item.capturedAt, tz)}</time>
                    <meter
                      value={item.followers}
                      max={Math.max(1, ...entries.map((row) => row.followers))}
                      aria-label="Obunachilar"
                    />
                    <span>{formatNumber(item.followers)}</span>
                  </div>
                ))}
              </div>
            );
          })}
          <details className="gr-details">
            <summary>Tasdiqlangan obunachilar sonini qo‘lda kiritish</summary>
            <form
              className="growth-form"
              onSubmit={(event) =>
                submit(event, (values) =>
                  void write('/growth/audience', {
                    brandId,
                    platform,
                    account: values.get('account'),
                    provenance: values.get('source'),
                    followers: Number(values.get('count')),
                    capturedAt: timestamp(values.get('time')),
                  }),
                )
              }
            >
              <label>
                Hisob <input name="account" required />
              </label>
              <label>
                Manba <input name="source" required />
              </label>
              <label>
                Obunachilar <input name="count" type="number" min="0" required />
              </label>
              <label>
                Vaqt <input name="time" type="datetime-local" required />
              </label>
              <Button type="submit" disabled={busy}>
                Saqlash
              </Button>
            </form>
          </details>
          {platform === 'telegram' && (
            <Button
              disabled={busy}
              variant="secondary"
              onClick={() => void write('/growth/audience/telegram', { brandId })}
            >
              Telegram obunachilar sonini yig‘ish
            </Button>
          )}
        </Card>
      )}

      {brandId && posts.length > 0 && (
        <Card className="gr-card">
          <details className="gr-details">
            <summary>Nashr statistikasini qo‘lda kiritish</summary>
            <form
              className="growth-form"
              onSubmit={(event) =>
                submit(event, (values) => {
                  const publication = posts.find(({ id }) => id === values.get('publication'));
                  if (!publication) return;
                  const metrics = Object.fromEntries(
                    metricNames.flatMap((metric) => {
                      const value = values.get(metric);
                      return value ? [[metric, Number(value)]] : [];
                    }),
                  );
                  void write('/metrics', {
                    ...metrics,
                    publicationId: publication.id,
                    draftId: publication.draftId,
                    platform,
                    provenance: values.get('source'),
                    capturedAt: timestamp(values.get('time')),
                  });
                })
              }
            >
              <label>
                Nashr
                <select name="publication">
                  {posts.map((post) => (
                    <option key={post.id} value={post.id}>
                      {post.title.slice(0, 60)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Manba <input name="source" required />
              </label>
              <label>
                Vaqt <input name="time" type="datetime-local" required />
              </label>
              {metricNames.map((metric) => (
                <label key={metric}>
                  {metricLabels[metric]}
                  <input
                    name={metric}
                    type="number"
                    min="0"
                    step={metric === 'retentionPercent' ? '0.01' : '1'}
                  />
                </label>
              ))}
              <Button type="submit" disabled={busy}>
                Saqlash
              </Button>
            </form>
          </details>
        </Card>
      )}

      {brandId && platform === 'instagram' && posts.length > 0 && (
        <Card className="gr-card">
          <details className="gr-details">
            <summary>Instagram statistikasini yuklash</summary>
            <form
              className="growth-form"
              onSubmit={(event) =>
                submit(event, (values) =>
                  void write('/metrics/instagram', { brandId, publicationId: values.get('id') }),
                )
              }
            >
              <label>
                Nashr
                <select name="id">
                  {posts.map((post) => (
                    <option key={post.id} value={post.id}>
                      {post.title.slice(0, 60)}
                    </option>
                  ))}
                </select>
              </label>
              <Button type="submit" disabled={busy}>
                Yig‘ish
              </Button>
            </form>
          </details>
        </Card>
      )}

      {activeTab === 'strategy' && (report?.experiments.length ?? 0) > 0 && (
        <Card className="gr-card">
          <h2>Tajribalar</h2>
        {brandId && (
          <details className="gr-details">
            <summary>Yangi tajriba taklif qilish</summary>
            <form
              className="growth-form"
              onSubmit={(event) =>
                submit(event, (values) =>
                  void write('/growth/experiments', {
                    brandId,
                    platform,
                    title: values.get('title'),
                    hypothesis: values.get('hypothesis'),
                    variants: [values.get('a'), values.get('b')],
                    baseline: values.get('baseline'),
                    confounders: values.get('confounders'),
                    metric: values.get('metric'),
                    windowHours: Number(values.get('hours')),
                    minimumSample: Number(values.get('sample')),
                  }),
                )
              }
            >
              {(
                [
                  ['title', 'Nomi'],
                  ['hypothesis', 'Gipoteza'],
                  ['baseline', 'Boshlang‘ich holat'],
                  ['confounders', 'Tashqi omillar'],
                  ['a', 'Variant A'],
                  ['b', 'Variant B'],
                ] as const
              ).map(([field, label]) => (
                <label key={field}>
                  {label} <input name={field} required />
                </label>
              ))}
              <label>
                Maqsadli ko‘rsatkich
                <select name="metric">
                  {metricNames
                    .filter((metric) => metric !== 'profileInteractions')
                    .map((metric) => (
                      <option key={metric} value={metric}>
                        {metricLabels[metric]}
                      </option>
                    ))}
                </select>
              </label>
              <label>
                Kuzatuv oynasi (soat)
                <input type="number" name="hours" min="24" max="720" defaultValue="48" required />
              </label>
              <label>
                Minimal namuna
                <input type="number" name="sample" min="3" max="20" defaultValue="3" required />
              </label>
              <Button type="submit" disabled={busy}>
                Taklifni saqlash
              </Button>
            </form>
          </details>
        )}
        {report?.experiments.map((item) => (
          <article key={item.id} className="growth-experiment">
            <h3>{item.title}</h3>
            <p>
              {item.hypothesis} · {item.status}
            </p>
            {item.result && (
              <>
                <p>{item.result.conclusion}</p>
                <ul>
                  {item.result.variants.map((variant) => (
                    <li key={variant.variant}>
                      {variant.variant} · n={variant.sample} · {formatNumber(variant.mean)}
                    </li>
                  ))}
                </ul>
              </>
            )}
            <div className="gr-action-row">
              {item.status === 'proposed' && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    void write('/growth/experiments/' + item.id, { action: 'approve' }, 'PATCH')
                  }
                >
                  Tasdiqlash
                </Button>
              )}
              {item.status === 'collecting' && (
                <Button
                  disabled={busy}
                  onClick={() =>
                    void write('/growth/experiments/' + item.id, { action: 'evaluate' }, 'PATCH')
                  }
                >
                  Baholash
                </Button>
              )}
              {['proposed', 'approved', 'collecting'].includes(item.status) && (
                <Button
                  disabled={busy}
                  variant="ghost"
                  onClick={() =>
                    void write('/growth/experiments/' + item.id, { action: 'cancel' }, 'PATCH')
                  }
                >
                  Bekor qilish
                </Button>
              )}
            </div>
            {brandId &&
              ['approved', 'collecting'].includes(item.status) &&
              posts.some((post) => !item.assignments[post.id]) && (
                <form
                  className="growth-form"
                  onSubmit={(event) =>
                    submit(event, (values) =>
                      void write('/growth/experiments/' + item.id + '/publications', {
                        publicationId: values.get('id'),
                        variant: values.get('variant'),
                      }),
                    )
                  }
                >
                  <label>
                    Nashr
                    <select name="id">
                      {posts
                        .filter((post) => !item.assignments[post.id])
                        .map((post) => (
                          <option key={post.id} value={post.id}>
                            {post.title.slice(0, 60)}
                          </option>
                        ))}
                    </select>
                  </label>
                  <label>
                    Variant
                    <select name="variant">
                      {item.variants.map((variant) => (
                        <option key={variant}>{variant}</option>
                      ))}
                    </select>
                  </label>
                  <Button type="submit" disabled={busy}>
                    Bog‘lash
                  </Button>
                </form>
              )}
          </article>
        ))}
        </Card>
      )}

      {activeTab === 'strategy' && brandId && (
        <Card className="gr-card">
          <div className="gr-card-head">
            <h2>Strategiya tarixi</h2>
            <Button disabled={busy} onClick={() => void write('/growth/strategy', { brandId })}>
              30 kunlik strategiya taklif qilish
            </Button>
          </div>
          {report?.strategies.map((item) => (
            <article key={item.id} className="growth-experiment">
              <h3>{item.proposal.objective}</h3>
              <p>
                {item.status} · Ko‘rib chiqish: {formatDate(item.reviewAt)}
              </p>
              <ul>
                {item.proposal.actions.map((action) => (
                  <li key={action}>{action}</li>
                ))}
              </ul>
              <p>{item.proposal.measurement}</p>
              <small>{item.proposal.uncertainty}</small>
              {item.status === 'proposed' && (
                <Button
                  disabled={busy}
                  onClick={() => void write('/growth/strategy/' + item.id + '/approve')}
                >
                  Tasdiqlash
                </Button>
              )}
            </article>
          ))}
        </Card>
      )}

      {activeTab === 'overview' && brandId && community && (
        <AudienceDashboard
          community={community}
          busy={busy}
          onToggle={(enabled) => void write(`/community/${brandId}/learning`, { enabled }, 'PATCH')}
        />
      )}

      {activeTab === 'overview' && community && (
        <Card className="gr-card">
          <h2>Auditoriya fikrlari</h2>
          <p className="gr-empty-text">Auditoriya savollari va qo‘lda kiritilgan fikrlar.</p>
          <label className="gr-policy-label">
            Javob siyosati
            <select
              className="gr-control"
              disabled={busy}
              value={community.policy}
              onChange={(event) =>
                void write('/community/' + brandId + '/policy', { mode: event.target.value }, 'PATCH')
              }
            >
              <option value="disabled">O‘chiq</option>
              <option value="suggestions">Takliflar</option>
              <option value="owner-approved">Egasi tasdiqlagan qoralamalar</option>
            </select>
          </label>
          <details className="gr-details">
            <summary>Fikrni qo‘lda kiritish</summary>
            <form
              className="growth-form"
              onSubmit={(event) =>
                submit(event, (values) =>
                  void write('/community/signals', {
                    brandId,
                    platform,
                    discussion: values.get('discussion'),
                    externalId: values.get('externalId'),
                    topic: values.get('topic'),
                    summary: values.get('summary'),
                    category: values.get('category'),
                    occurredAt: timestamp(values.get('time')),
                  }),
                )
              }
            >
              {['discussion', 'externalId', 'topic', 'summary'].map((field) => (
                <label key={field}>
                  {field} <input name={field} required />
                </label>
              ))}
              <label>
                Kategoriya
                <select name="category">
                  {['question', 'request', 'feedback', 'correction', 'complaint', 'abuse'].map(
                    (kind) => (
                      <option key={kind}>{kind}</option>
                    ),
                  )}
                </select>
              </label>
              <label>
                Vaqt <input name="time" type="datetime-local" required />
              </label>
              <Button type="submit" disabled={busy}>
                Kiritish
              </Button>
            </form>
          </details>
          {community.topics.map((item) => (
            <p key={item.platform + item.topic} className="gr-empty-text">
              {item.topic} · {item.platform} · {item.sample} ta qayd ({item.discussions} muhokama) · {item.confidence}
            </p>
          ))}
          {community.signals.slice(0, 15).map((item) => (
            <article key={item.id} className="growth-experiment">
              <h3>{item.topic}</h3>
              <p>
                {item.summary} · {item.category}
              </p>
              <div className="gr-action-row">
                {item.source !== 'community-agent' && community.policy !== 'disabled' && (
                  <Button
                    variant="secondary"
                    onClick={() => askAtlas('Prepare community reply ' + item.id)}
                  >
                    Atlas bilan javob yozish
                  </Button>
                )}
                {item.status === 'open' && ['question', 'request', 'feedback'].includes(item.category) && (
                  <Button
                    disabled={busy}
                    onClick={() => void write('/community/signals/' + item.id + '/accept')}
                  >
                    Content Bank’ga qo‘shish
                  </Button>
                )}
              </div>
            </article>
          ))}
          {community.replies.map((reply) => (
            <article key={reply.id} className="growth-experiment">
              <p>{reply.reply}</p>
              <small>{reply.status} · Mahalliy qoralama</small>
              {community.policy === 'owner-approved' && reply.status === 'proposed' && (
                <Button
                  disabled={busy}
                  onClick={() => void write('/community/replies/' + reply.id + '/approve')}
                >
                  Tasdiqlash
                </Button>
              )}
            </article>
          ))}
        </Card>
      )}
    </section>
  );
}
