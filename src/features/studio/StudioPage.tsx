import { useEffect, useState } from 'react';
import {
  CalendarDays,
  ChevronDown,
  Clapperboard,
  FileText,
  Images,
  Lightbulb,
  Search,
  Send,
} from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { BrandIcon } from '../../components/ui/BrandIcon';
import { useActiveBrand } from '../../hooks/useActiveBrand';
import { apiRequest, useOwnerSession } from '../../services/apiClient';
import { contentApi } from '../../services/contentApi';
import { getIntelligence, type MarketOpportunity } from '../../services/intelligenceApi';
import { useAtlasDraftStore } from '../atlas/useAtlasDraftStore';
import { ContentWorkspace } from '../content/ContentWorkspace';
import { CreativeProjects } from './CreativeProjects';
import { InstagramDailyPlan } from './InstagramDailyPlan';
import { PublicationHistory } from './PublicationHistory';
import { ReelsStudio } from './ReelsStudio';
import { ScheduledPosts } from './ScheduledPosts';
import { StudioTabs } from './StudioTabs';
import { tashkentNow } from './studioFormat';
import './studio.css';

type StudioChannel = 'telegram' | 'instagram';
type TelegramTab = 'drafts' | 'scheduled' | 'published' | 'ideas';
type InstagramTab = 'reel' | 'posts' | 'scheduled' | 'published';

const CHANNEL_STORAGE_KEY = 'aios.studio.channel';

const TELEGRAM_TABS: ReadonlyArray<{ id: TelegramTab; label: string; icon: typeof FileText }> = [
  { id: 'drafts', label: 'Draftlar', icon: FileText },
  { id: 'scheduled', label: 'Rejada', icon: CalendarDays },
  { id: 'published', label: 'Joylangan', icon: Send },
  { id: 'ideas', label: 'G‘oyalar', icon: Lightbulb },
];

const INSTAGRAM_TABS: ReadonlyArray<{ id: InstagramTab; label: string; icon: typeof Clapperboard }> = [
  { id: 'reel', label: 'Bugungi Reel', icon: Clapperboard },
  { id: 'posts', label: 'Postlar & Carousel', icon: Images },
  { id: 'scheduled', label: 'Rejada', icon: CalendarDays },
  { id: 'published', label: 'Joylangan', icon: Send },
];

function readSavedChannel(): StudioChannel {
  try {
    const value = localStorage.getItem(CHANNEL_STORAGE_KEY);
    return value === 'instagram' ? 'instagram' : 'telegram';
  } catch {
    return 'telegram';
  }
}

function saveChannel(channel: StudioChannel) {
  try {
    localStorage.setItem(CHANNEL_STORAGE_KEY, channel);
  } catch { /* ignore storage restrictions */ }
}

type PublicationSummary = {
  draftId: string;
  platform: string;
  status: string;
  publishedAt: string | null;
  createdAt: string;
};

export function StudioPage({ collection = 'studio' }: { collection?: 'studio' | 'bank' }) {
  const [params, setParams] = useSearchParams();
  const authorized = useOwnerSession();
  const { brandName } = useActiveBrand();
  const isBank = collection === 'bank';

  const paramChannel = params.get('channel');
  const legacyView = params.get('view');
  const hasDraftParam = Boolean(params.get('draft'));

  const [counts, setCounts] = useState<{ telegram: number; instagram: number }>({ telegram: 0, instagram: 0 });
  const [publishedDraftIds, setPublishedDraftIds] = useState<Set<string>>(() => new Set());
  const [instagramPublishedToday, setInstagramPublishedToday] = useState(false);

  const channel: StudioChannel =
    paramChannel === 'telegram' || paramChannel === 'instagram'
      ? paramChannel
      : legacyView === 'carousel'
        ? 'instagram'
        : legacyView === 'ideas'
          ? 'telegram'
          : readSavedChannel();

  const paramTab = params.get('tab');
  const telegramTab: TelegramTab = hasDraftParam
    ? 'drafts'
    : paramTab === 'drafts' || paramTab === 'scheduled' || paramTab === 'published' || paramTab === 'ideas'
      ? paramTab
      : legacyView === 'scheduled'
        ? 'scheduled'
        : legacyView === 'published'
          ? 'published'
          : legacyView === 'ideas'
            ? 'ideas'
            : 'drafts';

  const instagramTab: InstagramTab = hasDraftParam
    ? 'posts'
    : paramTab === 'reel' || paramTab === 'posts' || paramTab === 'scheduled' || paramTab === 'published'
      ? paramTab
      : legacyView === 'carousel'
        ? 'posts'
        : legacyView === 'scheduled'
          ? 'scheduled'
          : legacyView === 'published'
            ? 'published'
            : 'reel';

  useEffect(() => {
    if (!isBank) saveChannel(channel);
  }, [channel, isBank]);

  useEffect(() => {
    if (!authorized || isBank) return;
    let active = true;
    const today = tashkentNow(new Date(), 'Asia/Tashkent').day;
    void Promise.allSettled([
      contentApi.list(),
      apiRequest<PublicationSummary[]>('/api/publishing/history'),
    ]).then(([draftsRes, pubsRes]) => {
      if (!active) return;
      if (draftsRes.status === 'fulfilled') {
        const list = draftsRes.value;
        setCounts({
          telegram: list.filter((item) => item.platform === 'telegram').length,
          instagram: list.filter((item) => item.platform === 'instagram').length,
        });
      }
      if (pubsRes.status === 'fulfilled') {
        const pubs = pubsRes.value;
        const done = new Set<string>();
        let igToday = false;
        for (const pub of pubs) {
          if (pub.status === 'PUBLISHED') {
            done.add(pub.draftId);
            if (pub.platform === 'instagram') {
              const stamp = pub.publishedAt ?? pub.createdAt;
              if (tashkentNow(new Date(stamp), 'Asia/Tashkent').day === today) {
                igToday = true;
              }
            }
          }
        }
        setPublishedDraftIds(done);
        setInstagramPublishedToday(igToday);
      }
    });
    return () => { active = false; };
  }, [authorized, isBank]);

  function selectChannel(next: StudioChannel) {
    saveChannel(next);
    const updated = new URLSearchParams();
    updated.set('channel', next);
    updated.set('tab', next === 'instagram' ? 'reel' : 'drafts');
    setParams(updated);
  }

  function selectTab(nextTab: TelegramTab | InstagramTab) {
    const updated = new URLSearchParams(params);
    updated.set('channel', channel);
    updated.set('tab', nextTab);
    updated.delete('view');
    updated.delete('draft');
    setParams(updated);
  }

  function jumpToReelUpload() {
    if (channel !== 'instagram' || instagramTab !== 'reel') {
      const updated = new URLSearchParams();
      updated.set('channel', 'instagram');
      updated.set('tab', 'reel');
      setParams(updated);
      window.setTimeout(() => {
        document.getElementById('reels-upload-step')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 120);
      return;
    }
    document.getElementById('reels-upload-step')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  if (isBank) {
    const view = hasDraftParam ? 'posts' : legacyView ?? 'ideas';
    return (
      <section className="studio-page">
        <header className="studio-header">
          <div>
            <h1>Kontent banki</h1>
            <p>{view === 'posts' ? 'Saqlangan qoralamalar.' : 'Kelajakdagi kontent uchun tasdiqlangan g‘oyalar.'}</p>
          </div>
        </header>
        <StudioTabs />
        <nav className="studio-tabs studio-bank-tabs" aria-label="Kontent banki bo‘limlari">
          <Link to="/studio/content-bank" aria-current={view === 'ideas' ? 'page' : undefined}>Tasdiqlangan g‘oyalar</Link>
          <Link to="/studio/content-bank?view=posts" aria-current={view === 'posts' ? 'page' : undefined}>Saqlangan qoralamalar</Link>
        </nav>
        {view === 'ideas' ? authorized && <ReviewedIdeas /> : <ContentWorkspace allowCreate={false} />}
      </section>
    );
  }

  return (
    <section className="studio-page studio-workspace-page">
      <header className="studio-workspace-header">
        <div>
          <h1>Kontent studiyasi</h1>
          <p>
            {channel === 'telegram'
              ? 'Telegram kanalingiz uchun qoralamalar, jadval, nashrlar va g‘oyalar.'
              : 'Instagram uchun kunlik Reel, postlar, carousel va nashr jadvali.'}
          </p>
        </div>

        <div className="studio-channel-switch" data-active={channel} role="tablist" aria-label="Kanalni tanlash">
          <button
            type="button"
            role="tab"
            className="studio-channel-pill studio-channel-pill--telegram"
            aria-selected={channel === 'telegram'}
            onClick={() => selectChannel('telegram')}
          >
            <BrandIcon brand="telegram" size={18} />
            <span>Telegram</span>
            <span className="studio-channel-count studio-channel-count--telegram">{counts.telegram}</span>
          </button>
          <button
            type="button"
            role="tab"
            className="studio-channel-pill studio-channel-pill--instagram"
            aria-selected={channel === 'instagram'}
            onClick={() => selectChannel('instagram')}
          >
            <BrandIcon brand="instagram" size={18} />
            <span>Instagram</span>
            <span className="studio-channel-count studio-channel-count--instagram">{counts.instagram}</span>
          </button>
        </div>
      </header>

      {channel === 'instagram' && (
        <InstagramDailyPlan
          publishedToday={instagramPublishedToday}
          onJumpToUpload={jumpToReelUpload}
        />
      )}

      <nav className="studio-subtabs" aria-label="Kanal bo‘limlari">
        {(channel === 'telegram' ? TELEGRAM_TABS : INSTAGRAM_TABS).map((tab) => {
          const Icon = tab.icon;
          const active = channel === 'telegram' ? telegramTab === tab.id : instagramTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              className={`studio-subtab${active ? ' is-active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => selectTab(tab.id)}
            >
              <Icon size={15} aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      <div key={`${channel}:${channel === 'telegram' ? telegramTab : instagramTab}`} className="studio-tab-panel">
        {channel === 'telegram' ? (
          telegramTab === 'scheduled' ? (
            <ScheduledPosts channel="telegram" />
          ) : telegramTab === 'published' ? (
            <PublicationHistory channel="telegram" />
          ) : telegramTab === 'ideas' ? (
            authorized ? <ReviewedIdeas channel="telegram" /> : null
          ) : (
            <ContentWorkspace channel="telegram" allowCreate publishedDraftIds={publishedDraftIds} />
          )
        ) : instagramTab === 'reel' ? (
          <ReelsStudio seed={params.get('topic') ?? ''} brand={brandName} active />
        ) : instagramTab === 'scheduled' ? (
          <ScheduledPosts channel="instagram" />
        ) : instagramTab === 'published' ? (
          <PublicationHistory channel="instagram" />
        ) : (
          <div className="studio-ig-posts">
            <ContentWorkspace channel="instagram" allowCreate publishedDraftIds={publishedDraftIds} />
            <div className="studio-ig-carousel-wrap">
              <CreativeProjects kind="carousel" />
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

function ReviewedIdeas({ channel }: { channel?: StudioChannel } = {}) {
  const [items, setItems] = useState<MarketOpportunity[]>();
  const [query, setQuery] = useState('');
  const navigate = useNavigate();
  const newConversation = useAtlasDraftStore(state => state.newConversation);
  const appendPrompt = useAtlasDraftStore(state => state.appendPrompt);

  function prepare(opportunity: MarketOpportunity, platform: 'telegram' | 'instagram') {
    newConversation();
    appendPrompt(`Imkoniyat ${opportunity.id} uchun ${platform} kontentini o‘zbekcha tayyorla`);
    navigate('/');
  }
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void getIntelligence('', controller.signal)
      .then(result => setItems(result.opportunities))
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, []);
  const ideas = items?.filter(item =>
    (!channel || item.platform === channel || item.platform === 'general') &&
    item.topic.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return <section className="studio-ideas">
    <h2>Ko‘rib chiqilgan g‘oyalar</h2>
    {error ? <p role="alert">G‘oyalarni yuklab bo‘lmadi.</p> :
      !ideas ? <div className="aios-skeleton-list" role="status" aria-label="G‘oyalar yuklanmoqda"><div className="aios-skeleton-card" /><div className="aios-skeleton-card" /><div className="aios-skeleton-card" /></div> : <>
        <label className="studio-search">
          <Search size={17} aria-hidden="true" />
          <input type="search" aria-label="G‘oyalarni qidirish" placeholder="G‘oyalarni qidirish..." value={query} onChange={event => setQuery(event.target.value)} />
        </label>
        {ideas.length === 0 && <p>{query.trim() ? 'Qidiruvga mos g‘oya topilmadi.' : 'Ko‘rib chiqilgan g‘oyalar hali yo‘q.'}</p>}
        {ideas.map(item =>
          <details key={item.id} className="studio-idea">
            <summary>
              <strong>{item.topic}</strong>
              {!channel && <span className="studio-chip studio-chip--muted">{item.platform === 'telegram' ? 'Telegram' : item.platform === 'instagram' ? 'Instagram' : 'Umumiy'}</span>}
              <ChevronDown size={16} aria-hidden="true" />
            </summary>
            <div className="panel-body">
              <p>{item.rationale}</p>
              <p>{item.angle}</p>
              <ul>{item.evidence.map(evidence => <li key={evidence.id}>{evidence.title}</li>)}</ul>
              <div className="studio-btn-row">
                {(item.platform === 'general' || item.platform === 'telegram') && (!channel || channel === 'telegram') &&
                  <button type="button" className="studio-btn studio-btn--primary studio-btn--sm" onClick={() => prepare(item, 'telegram')}>Telegram qoralamasi</button>}
                {(item.platform === 'general' || item.platform === 'instagram') && (!channel || channel === 'instagram') &&
                  <button type="button" className="studio-btn studio-btn--primary studio-btn--sm" onClick={() => prepare(item, 'instagram')}>Instagram qoralamasi</button>}
              </div>
            </div>
          </details>)}
      </>}
  </section>;
}
