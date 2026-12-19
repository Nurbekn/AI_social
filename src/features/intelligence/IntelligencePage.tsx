import { AnalyticsTabs } from '../growth/AnalyticsTabs';
import { formatUzDashDateTime } from '../studio/studioFormat';
import '../studio/studio.css';
import { ExternalLink as ExternalBrowserLink } from '../../components/common/ExternalLink';
import { useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Activity,
  Clapperboard,
  Database,
  ExternalLink,
  Globe,
  Lightbulb,
  Orbit,
  Radar,
  RefreshCw,
  ScanEye,
  Send,
} from 'lucide-react';
import { Button } from '../../components/ui/Button';
import { Card } from '../../components/ui/Card';
import { useOwnerSession } from '../../services/apiClient';
import {
  collectResearch,
  createBrandProfile,
  getIntelligence,
  updateResearchSource,
} from '../../services/intelligenceApi';
import type {
  MarketDashboard,
  MarketEvidence,
  MarketOpportunity,
  MarketTrend,
} from '../../services/intelligenceApi';
import { useAtlasDraftStore } from '../atlas/useAtlasDraftStore';
import './intelligence.css';

const tabs = [
  { id: 'ranked', label: 'Trendlar', icon: Radar, accent: 'violet' },
  { id: 'opportunities', label: 'Kontent imkoniyatlari', icon: Lightbulb, accent: 'amber' },
  { id: 'competitors', label: 'Raqobatchilar', icon: ScanEye, accent: 'cyan' },
  { id: 'local', label: 'O‘zbekiston', icon: Globe, accent: 'emerald' },
  { id: 'audience', label: 'Auditoriya', icon: Activity, accent: 'rose' },
  { id: 'sources', label: 'Manbalar va jadval', icon: Database, accent: 'sky' },
] as const;
type Tab = (typeof tabs)[number]['id'];
type Result = { status: 'loading' | 'error' } | { status: 'success'; data: MarketDashboard };

const statuses: Record<string, string> = {
  EMERGING: 'Yangi yo‘nalish', ESTABLISHED: 'Shakllangan mavzu', EVERGREEN: 'Doimiy dolzarb',
  WEAK_SIGNAL: 'Dalil kam', EVENT: 'Tadbir', DEFERRED: 'Keyinga qoldirilgan', FAILED: 'Xatolik',
  RUNNING: 'Bajarilmoqda', COMPLETED: 'Tayyor', CACHED: 'Keshdan', PROPOSED: 'Taklif',
  VALIDATED: 'Tekshirilgan', WAITING_DEPENDENCY: 'Oldingi bosqichni kutmoqda', QUEUED: 'Navbatda',
};

function timestamp(value?: string | null, zone?: string) {
  if (!value || !Number.isFinite(Date.parse(value))) return 'Mavjud emas';
  return formatUzDashDateTime(value, zone || 'Asia/Tashkent');
}

function safeUrl(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

const RELEASE_NOISE_RE =
  /\b(node\.?js\s+v?\d+\.\d+\.\d+|v?\d+\.\d+\.\d+[-\s]?(alpha|beta|rc|nightly|pre|canary)|patch release|security release|maintenance release|minor release)\b/i;

function normalizeTitleStem(title: string): string {
  return title
    .toLowerCase()
    .replace(/\bv?\d+\.\d+(?:\.\d+)?(?:[-+][a-z0-9.]+)?\b/g, '')
    .replace(/\((current|lts|beta|alpha|rc)\)/gi, '')
    .replace(/[^a-z0-9\u0400-\u04ff]+/g, ' ')
    .trim();
}

function tokenSet(text: string): Set<string> {
  return new Set(
    normalizeTitleStem(text)
      .split(' ')
      .filter((w) => w.length > 2),
  );
}

function isNearDuplicateTitle(a: string, b: string): boolean {
  const stemA = normalizeTitleStem(a);
  const stemB = normalizeTitleStem(b);
  if (!stemA || !stemB) return false;
  if (stemA === stemB) return true;
  if (stemA.length >= 12 && stemB.length >= 12 && (stemA.includes(stemB) || stemB.includes(stemA))) {
    return true;
  }
  const setA = tokenSet(a);
  const setB = tokenSet(b);
  if (!setA.size || !setB.size) return false;
  let overlap = 0;
  for (const token of setA) {
    if (setB.has(token)) overlap++;
  }
  const union = setA.size + setB.size - overlap;
  return union > 0 && overlap / union >= 0.72;
}

function dedupeTrends(items: MarketTrend[]): MarketTrend[] {
  const sorted = [...items].sort((a, b) => b.score - a.score);
  const deduped: MarketTrend[] = [];
  for (const item of sorted) {
    const match = deduped.find((existing) => isNearDuplicateTitle(existing.title, item.title));
    if (match) {
      const seenUrls = new Set(match.evidence.map((e) => e.url));
      for (const ev of item.evidence) {
        if (!seenUrls.has(ev.url)) {
          match.evidence = [...match.evidence, ev];
          seenUrls.add(ev.url);
        }
      }
      match.sourceCount = Math.max(match.sourceCount, match.evidence.length);
    } else {
      deduped.push({ ...item, evidence: [...item.evidence] });
    }
  }
  const nonNoise = deduped.filter((item) => !RELEASE_NOISE_RE.test(item.title));
  return nonNoise.length >= 3 ? nonNoise : deduped;
}

function dedupeOpportunities(items: MarketOpportunity[]): MarketOpportunity[] {
  const deduped: MarketOpportunity[] = [];
  for (const item of items) {
    if (!deduped.some((existing) => isNearDuplicateTitle(existing.topic, item.topic))) {
      deduped.push(item);
    }
  }
  const nonNoise = deduped.filter((item) => !RELEASE_NOISE_RE.test(item.topic));
  return nonNoise.length >= 2 ? nonNoise : deduped;
}

function EvidenceList({ evidence, timezone }: { evidence: MarketEvidence[]; timezone: string }) {
  return (
    <details className="intelligence-sources">
      <summary>Manbalar ({evidence.length})</summary>
      {evidence.map((source) => {
        const url = safeUrl(source.url);
        return url ? (
          <ExternalBrowserLink key={source.id} href={url}>
            <ExternalLink size={14} />
            <span>
              {source.title}
              <small>
                {source.source} · {timestamp(source.publishedAt ?? source.collectedAt, timezone)}
              </small>
            </span>
          </ExternalBrowserLink>
        ) : (
          <p key={source.id}>{source.title}</p>
        );
      })}
    </details>
  );
}

function TrendCard({
  item,
  timezone,
  onTelegramDraft,
  onCreateReel,
}: {
  item: MarketTrend;
  timezone: string;
  onTelegramDraft: (topic: string) => void;
  onCreateReel: (topic: string) => void;
}) {
  return (
    <Card className="intelligence-item intl-card">
      <div className="intelligence-item-meta">
        <span className="intl-meta-pills">
          <span className="intl-badge intl-badge--cat">{statuses[item.category] ?? item.category}</span>
          <span className="intl-badge">{item.sourceCount} manba</span>
          <span className="intl-badge intl-badge--score">{item.score} ball</span>
        </span>
        <span>
          {item.eventDate ? `Tadbir kuni ${item.eventDate}` : timestamp(item.collectedAt, timezone)}
          {item.stale ? ' · Yangilash kerak' : ''}
        </span>
      </div>
      <h2>{item.title}</h2>
      {item.summary && <p className="intelligence-summary">{item.summary}</p>}
      <div className="intl-card-footer">
        <div className="intl-card-ctas">
          <button
            type="button"
            className="intl-cta-btn intl-cta-btn--telegram"
            onClick={() => onTelegramDraft(item.title)}
          >
            <Send size={13} aria-hidden="true" />
            Telegram Draft
          </button>
          <button
            type="button"
            className="intl-cta-btn intl-cta-btn--reel"
            onClick={() => onCreateReel(item.title)}
          >
            <Clapperboard size={13} aria-hidden="true" />
            Reel yaratish
          </button>
        </div>
        <div className="intl-card-disclosures">
          <details>
            <summary>Baholash tafsilotlari</summary>
            <p>
              Dolzarblik {item.breakdown.freshness}, brendga moslik {item.breakdown.relevance}, auditoriya{' '}
              {item.breakdown.audience}, hudud {item.breakdown.geography}, amaliy foyda{' '}
              {item.breakdown.practical}, manba sifati {item.breakdown.sourceQuality}.
            </p>
            {item.matchedKeywords.length > 0 && <p>{item.matchedKeywords.join(', ')}</p>}
          </details>
          <EvidenceList evidence={item.evidence} timezone={timezone} />
        </div>
      </div>
    </Card>
  );
}

function CreateBrand({ onCreated }: { onCreated: (id: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const form = new FormData(event.currentTarget);
    const field = (key: string) => String(form.get(key) ?? '').trim();
    setBusy(true);
    setError('');
    try {
      const created = await createBrandProfile({
        name: field('name'),
        audience: field('audience'),
        tone: field('tone'),
        language: field('language'),
        keywords: field('keywords')
          .split(',')
          .map((value) => value.trim())
          .filter(Boolean),
        rules: field('rules'),
      });
      onCreated(created.id);
    } catch {
      setError('Brendni saqlab bo‘lmadi. Nom, auditoriya va kalit so‘zlarni tekshiring.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="intelligence-item intl-brand-details">
      <summary>Brand DNA yaratish</summary>
      <form className="intelligence-actions" onSubmit={(event) => void submit(event)}>
        <label>
          Brend nomi
          <input name="name" required maxLength={32} />
        </label>
        <label>
          Auditoriya
          <input name="audience" required maxLength={500} />
        </label>
        <label>
          Uslub
          <input name="tone" required maxLength={300} />
        </label>
        <label>
          Til
          <select name="language">
            <option value="uz">O‘zbekcha</option>
            <option value="en">English</option>
            <option value="ru">Русский</option>
          </select>
        </label>
        <label>
          Kalit so‘zlar
          <input name="keywords" required maxLength={500} />
        </label>
        <label>
          Kontent qoidalari
          <textarea name="rules" maxLength={600} />
        </label>
        <button disabled={busy}>{busy ? 'Saqlanmoqda…' : 'Brendni saqlash'}</button>
        {error && <p role="alert">{error}</p>}
      </form>
    </details>
  );
}

export function IntelligencePage() {
  const authorized = useOwnerSession();
  const navigate = useNavigate();
  const [category, setCategory] = useState<Tab>('ranked');
  const [brandId, setBrandId] = useState('');
  const [result, setResult] = useState<Result>({ status: 'loading' });
  const [revision, setRevision] = useState(0);
  const [sourceBusy, setSourceBusy] = useState('');
  const [collecting, setCollecting] = useState(false);
  const [notice, setNotice] = useState('');
  const newConversation = useAtlasDraftStore((state) => state.newConversation);
  const appendPrompt = useAtlasDraftStore((state) => state.appendPrompt);

  useEffect(() => {
    if (!authorized) return;
    const controller = new AbortController();
    getIntelligence(brandId, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ status: 'success', data });
      })
      .catch(() => {
        if (!controller.signal.aborted) setResult({ status: 'error' });
      });
    return () => controller.abort();
  }, [authorized, brandId, revision]);

  function refresh() {
    setResult({ status: 'loading' });
    setRevision((value) => value + 1);
  }

  async function refreshTrends() {
    setCollecting(true);
    setNotice('');
    try {
      const results = await collectResearch();
      const totalNew = results.reduce((sum, item) => sum + (item.newItems || 0), 0);
      setNotice(
        totalNew > 0
          ? `${totalNew} ta yangi AI/IT signal yig‘ildi.`
          : 'Barcha faol manbalar tekshirildi — ma’lumotlar dolzarb.',
      );
      setRevision((value) => value + 1);
    } catch {
      setNotice('Trendlarni yangilashda xatolik yuz berdi.');
    } finally {
      setCollecting(false);
    }
  }

  function askAtlas(prompt?: string) {
    const brand =
      result.status === 'success'
        ? result.data.brands.find(({ id }) => id === brandId)
        : undefined;
    newConversation();
    appendPrompt(
      prompt ??
        (brand ? `Market intelligence for ${brand.id}` : 'Bugungi eng muhim AI yangiliklarini top.'),
    );
    navigate('/');
  }

  function startTelegramDraft(topicTitle: string) {
    askAtlas(`Telegram uchun o‘zbekcha post qoralama tayyorla: ${topicTitle}`);
  }

  function startReel(topicTitle: string) {
    navigate(`/studio?channel=instagram&tab=reel&topic=${encodeURIComponent(topicTitle)}`);
  }

  async function sourceAction(id: string, action: 'validate' | 'enable' | 'disable') {
    setSourceBusy(id);
    setNotice('');
    try {
      const response = await updateResearchSource(id, action);
      setNotice(response.detail ?? 'Manba holati yangilandi.');
      setRevision((value) => value + 1);
    } catch {
      setNotice('Manba holatini o‘zgartirib bo‘lmadi.');
    } finally {
      setSourceBusy('');
    }
  }

  const data = result.status === 'success' ? result.data : null;
  const rankedItems = data ? dedupeTrends(data.ranked) : [];
  const localItems = data ? dedupeTrends(data.local) : [];
  const opportunityItems = data ? dedupeOpportunities(data.opportunities) : [];

  return (
    <section className="intelligence-page">
      <header className="intelligence-header">
        <div className="intl-header-left">
          <h1>Bozor tahlili</h1>
          <AnalyticsTabs />
        </div>
        <div className="intelligence-actions">
          {data && data.brands.length > 1 && (
            <select
              className="intl-brand-select"
              aria-label="Brend"
              value={brandId}
              onChange={(event) => {
                const next = event.target.value;
                if (next === brandId) return;
                setResult({ status: 'loading' });
                setBrandId(next);
              }}
            >
              <option value="">Barcha brendlar</option>
              {data.brands.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {brand.name}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="intl-refresh-btn"
            disabled={!authorized || collecting || result.status === 'loading'}
            onClick={() => void refreshTrends()}
          >
            <RefreshCw size={15} aria-hidden="true" className={collecting ? 'intl-spin' : undefined} />
            {collecting ? 'Yangilanmoqda…' : 'Trendlarni yangilash'}
          </button>
          <Button onClick={() => askAtlas()}>
            <Orbit size={16} aria-hidden="true" />
            Atlas bilan tahlil
          </Button>
        </div>
      </header>

      {!authorized ? (
        <Card className="intelligence-empty">
          <p>Tadqiqot natijalarini ko‘rish uchun egasi sifatida ulaning.</p>
          <Link to="/settings">Sozlamalar</Link>
        </Card>
      ) : result.status === 'loading' ? (
        <Card>
          <p role="status">Tadqiqotlar yuklanmoqda…</p>
        </Card>
      ) : !data ? (
        <Card className="intelligence-empty">
          <p role="alert">Tadqiqot ma’lumotlari yuklanmadi.</p>
          <Button onClick={refresh}>Qayta urinish</Button>
        </Card>
      ) : (
        <>
          {/* Compact Horizontal Pill Tab Bar + Status Pill */}
          <div className="intl-toolbar">
            <nav className="intl-tabs-bar" aria-label="Bozor tahlili bo‘limlari">
              {tabs.map(({ id, label, icon: Icon, accent }) => {
                const count =
                  id === 'ranked'
                    ? rankedItems.length
                    : id === 'opportunities'
                      ? opportunityItems.length
                      : id === 'local'
                        ? localItems.length
                        : id === 'competitors'
                          ? data.competitors.length
                          : id === 'sources'
                            ? data.sources.length
                            : null;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={category === id}
                    data-accent={accent}
                    className={`intl-tab-pill ${category === id ? 'is-active' : ''}`}
                    onClick={() => setCategory(id)}
                  >
                    <Icon size={14} aria-hidden="true" />
                    <span>{label}</span>
                    {count !== null && count > 0 && <span className="intl-tab-count">{count}</span>}
                  </button>
                );
              })}
            </nav>

            <span
              className={`intl-status-pill ${data.search.status === 'UNAVAILABLE' ? 'is-local' : 'is-live'}`}
              title={
                data.search.status === 'UNAVAILABLE'
                  ? 'Natijalar saqlangan AI/IT RSS manbalariga asoslangan'
                  : 'Jonli veb-qidiruv faol'
              }
            >
              <span className="intl-status-dot" aria-hidden="true" />
              {data.search.status === 'UNAVAILABLE'
                ? `${data.sources.filter((s) => s.enabled).length} ta AI/IT manba`
                : 'Jonli veb-qidiruv'}
            </span>
          </div>

          {notice && (
            <p role="status" className="intl-notice">
              {notice}
            </p>
          )}

          {(category === 'ranked' || category === 'local') && (
            <div className="intelligence-list">
              {(category === 'ranked' ? rankedItems : localItems).length ? (
                (category === 'ranked' ? rankedItems : localItems).map((item) => (
                  <TrendCard
                    key={item.id}
                    item={item}
                    timezone={data.timezone}
                    onTelegramDraft={startTelegramDraft}
                    onCreateReel={startReel}
                  />
                ))
              ) : (
                <Card className="intelligence-empty">
                  <p>Mos AI/IT trendlar hozircha topilmadi. «Trendlarni yangilash» tugmasini bosing.</p>
                </Card>
              )}
            </div>
          )}

          {category === 'opportunities' && (
            <div className="intelligence-list">
              {!opportunityItems.length && (
                <Card className="intelligence-empty">
                  <p>Atlas tekshiruvidan o‘tgan imkoniyatlar hozircha yo‘q.</p>
                </Card>
              )}
              {opportunityItems.map((item) => (
                <Card key={item.id} className="intelligence-item intl-card">
                  <div className="intelligence-item-meta">
                    <span className="intl-meta-pills">
                      <span className="intl-badge intl-badge--cat">{item.platform}</span>
                      <span className="intl-badge">{item.format}</span>
                    </span>
                    <span>
                      {item.startDate} – {item.endDate} · {item.timezone}
                    </span>
                  </div>
                  <h2>{item.topic}</h2>
                  <p className="intelligence-summary">{item.rationale}</p>
                  <p className="intl-subline">
                    {item.audience} · {item.angle}
                  </p>
                  {item.risks.length > 0 && <p className="intl-subline">{item.risks.join(' · ')}</p>}
                  <div className="intl-card-footer">
                    <div className="intl-card-ctas">
                      <button
                        type="button"
                        className="intl-cta-btn intl-cta-btn--telegram"
                        onClick={() => startTelegramDraft(item.topic)}
                      >
                        <Send size={13} aria-hidden="true" />
                        Telegram Draft
                      </button>
                      <button
                        type="button"
                        className="intl-cta-btn intl-cta-btn--reel"
                        onClick={() => startReel(item.topic)}
                      >
                        <Clapperboard size={13} aria-hidden="true" />
                        Reel yaratish
                      </button>
                      <button
                        type="button"
                        className="intl-cta-btn intl-cta-btn--ghost"
                        onClick={() => askAtlas(`Explain opportunity ${item.id}`)}
                      >
                        Atlas izohi
                      </button>
                    </div>
                    <EvidenceList evidence={item.evidence} timezone={data.timezone} />
                  </div>
                </Card>
              ))}
            </div>
          )}

          {category === 'competitors' && (
            <div className="intelligence-list">
              {!data.competitors.length && (
                <Card className="intelligence-empty">Faol raqobatchi manbalari mavjud emas.</Card>
              )}
              {data.competitors.map((item) => (
                <Card key={item.id} className="intelligence-item intl-card">
                  <h2>{item.name}</h2>
                  <p>
                    {statuses[item.status] ?? item.status} · Oxirgi to‘plam{' '}
                    {timestamp(item.lastSuccessAt, data.timezone)}
                  </p>
                  <p>
                    {item.observedItems} ta kuzatilgan yozuv · So‘nggi 30 kunda sanasi ma’lum{' '}
                    {item.observedLast30Days} ta
                  </p>
                  <p>Media havolasi bor yozuvlar {item.observedFormats.entriesWithMediaReferences} ta</p>
                  {!!item.uncoveredBrandTopics?.length && (
                    <p>
                      Kuzatilgan materiallarda yoritilmagan brend mavzulari{' '}
                      {item.uncoveredBrandTopics.join(', ')}
                    </p>
                  )}
                  <p>{item.topics.map(([label, count]) => `${label} (${count})`).join(', ')}</p>
                  <p>{item.limitation}</p>
                  <EvidenceList evidence={item.evidence} timezone={data.timezone} />
                </Card>
              ))}
            </div>
          )}

          {category === 'audience' &&
            (data.audience ? (
              <Card className="intelligence-item intl-card">
                <p>
                  {data.audience.publishedPosts} ta nashr · {data.audience.postsWithUsableMetrics}{' '}
                  tasida foydalanish mumkin bo‘lgan ko‘rsatkichlar
                </p>
                <p>{data.audience.limitation}</p>
                {data.audience.segments.map((item) => (
                  <p key={`${item.platform}:${item.dimension}:${item.label}`}>
                    {item.platform} · {item.label} · {item.posts} ta ·{' '}
                    {item.engagementRate === null ? 'Namuna yetarli emas' : `${item.engagementRate}%`}
                  </p>
                ))}
                {data.audience.feedback.map(({ text, count }) => (
                  <p key={text}>
                    {text} · {count} ta
                  </p>
                ))}
              </Card>
            ) : (
              <Card className="intelligence-empty">
                Auditoriya dalillarini ko‘rish uchun brendni tanlang.
              </Card>
            ))}

          {category === 'sources' && (
            <div className="intelligence-list">
              <CreateBrand
                onCreated={(id) => {
                  setBrandId(id);
                  refresh();
                }}
              />
              {data.sources.map((source) => (
                <Card key={source.id} className="intelligence-item intl-card">
                  <div className="intelligence-item-meta">
                    <span className="intl-meta-pills">
                      <span className="intl-badge">{source.adapter}</span>
                      <span className="intl-badge">{source.category}</span>
                      <span className={`intl-badge ${source.enabled ? 'intl-badge--ok' : ''}`}>
                        {source.enabled ? 'Faol' : 'O‘chiq'}
                      </span>
                    </span>
                    <span>{statuses[source.status] ?? source.status}</span>
                  </div>
                  <h2>{source.name}</h2>
                  <p className="intl-subline">
                    Oxirgi tekshiruv: {timestamp(source.lastSuccessAt, data.timezone)} · Keyingi urinish:{' '}
                    {timestamp(source.nextAttemptAt, data.timezone)}
                  </p>
                  {source.error && <p role="alert">{source.error}</p>}
                  <div className="intelligence-actions">
                    <Button
                      variant="secondary"
                      disabled={!!sourceBusy}
                      onClick={() => void sourceAction(source.id, 'validate')}
                    >
                      Tekshirish
                    </Button>
                    <Button
                      variant="secondary"
                      disabled={!!sourceBusy || (!source.enabled && !source.validatedAt)}
                      onClick={() => void sourceAction(source.id, source.enabled ? 'disable' : 'enable')}
                    >
                      {source.enabled ? 'O‘chirish' : 'Yoqish'}
                    </Button>
                  </div>
                </Card>
              ))}
              <Card className="intelligence-item intl-card">
                <h2>Rejalashtirilgan yig‘ish</h2>
                {!data.jobs.length && <p className="intl-subline">Jadval bo‘sh.</p>}
                {data.jobs.map((job) => (
                  <details key={job.id}>
                    <summary>
                      {timestamp(job.runAt, data.timezone)} · {statuses[job.status] ?? job.status}
                      {job.repeatDailyTimezone ? ' · Har kuni' : ''}
                    </summary>
                    <p>{job.summary ?? job.id}</p>
                  </details>
                ))}
                <h2>Tahlil jarayonlari</h2>
                {!data.workflows.length && <p className="intl-subline">Saqlangan jarayonlar yo‘q.</p>}
                {data.workflows.map((workflow) => (
                  <details key={workflow.id}>
                    <summary>{workflow.objective}</summary>
                    {workflow.tasks.map((task) => (
                      <p key={task.key}>
                        {task.key} · {statuses[task.status] ?? task.status} {task.detail}
                      </p>
                    ))}
                    <Button variant="secondary" onClick={() => askAtlas(`Show workflow ${workflow.id}`)}>
                      Atlas tafsilotlari
                    </Button>
                  </details>
                ))}
              </Card>
            </div>
          )}
        </>
      )}
    </section>
  );
}
