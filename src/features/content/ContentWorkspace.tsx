import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  Check,
  ChevronRight,
  FileText,
  Film,
  Image as ImageIcon,
  Plus,
  Search,
  Sparkles,
  Upload,
} from 'lucide-react';
import { BrandIcon } from '../../components/ui/BrandIcon';
import { isTestBrandName } from '../../hooks/useActiveBrand';
import { contentApi, type ContentDraft, type ProductionInput, type ProductionWorkflow } from '../../services/contentApi';
import { imageAssetApi, type RealMediaCandidate } from '../../services/imageAssetApi';
import { ImageAssetPanel } from './ImageAssetPanel';
import { VisualBriefPanel } from './VisualBriefPanel';
import {
  publishingApi,
  type PublicationRecord,
  type PublishPlatform,
} from '../../services/publishingApi';
import { creativeProjects } from '../../services/creativeProjectApi';
import { readLocalEdit, writeLocalEdit } from '../../services/localEdits';
import { apiFeedback, taskMessage, taskStatus } from '../../components/common/taskFeedback';
import { useOwnerSession } from '../../services/apiClient';
import { formatUzDate } from '../studio/studioFormat';

export function ContentWorkspace({
  allowCreate = true,
  channel,
  publishedDraftIds,
}: {
  allowCreate?: boolean;
  channel?: 'telegram' | 'instagram';
  publishedDraftIds?: ReadonlySet<string>;
} = {}) {
  const authorized = useOwnerSession();
  const [params] = useSearchParams();
  const draftId = params.get('draft');
  const creative = params.get('creative') === '1';
  const images = params.get('images') === '1';
  return authorized ? (
    <Workspace
      key={`${draftId}:${creative}:${images}:${channel ?? 'all'}`}
      draftId={draftId}
      creative={creative}
      images={images}
      allowCreate={allowCreate}
      channel={channel}
      publishedDraftIds={publishedDraftIds}
    />
  ) : <p>Davom etish uchun Sozlamalarda ish maydoniga ulaning.</p>;
}

function Workspace({
  draftId,
  creative,
  images,
  allowCreate,
  channel,
  publishedDraftIds,
}: {
  draftId: string | null;
  creative: boolean;
  images: boolean;
  allowCreate: boolean;
  channel?: 'telegram' | 'instagram';
  publishedDraftIds?: ReadonlySet<string>;
}) {
  const [drafts, setDrafts] = useState<ContentDraft[]>();
  const [query, setQuery] = useState('');
  const [platform, setPlatform] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    async function load() {
      try {
        const items = await contentApi.list();
        if (cancelled) return;
        const selected = items.find(item => item.id === draftId);
        if (selected) setDrafts([selected, ...items.filter(item => item.id !== draftId)]);
        else {
          setDrafts(items);
          if (draftId) {
            const draft = await contentApi.get(draftId);
            if (!cancelled) setDrafts([draft, ...items]);
          }
        }
      } catch {
        if (!cancelled) setError('Qoralama yuklanmadi. Havolani yoki ulanishni tekshiring.');
      }
    }
    void load();
    return () => { cancelled = true; };
  }, [draftId]);

  const activePlatform = channel ?? platform;
  const filtered = drafts?.filter(draft =>
    (!activePlatform || activePlatform === draft.platform || draft.id === draftId) &&
    `${draft.topic} ${draft.text}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return <section className="content-workspace">
    {allowCreate && <CreatePost onDraft={draft => setDrafts(items => [draft, ...(items ?? []).filter(item => item.id !== draft.id)])} />}
    <div className="studio-actions studio-filter-bar">
      <label className="studio-search">
        <Search size={17} aria-hidden="true" />
        <input type="search" aria-label="Postlarni qidirish" placeholder="Postlarni qidirish..." value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      {!channel && (
        <select className="studio-filter" aria-label="Qoralama platformasi" value={platform} onChange={event => setPlatform(event.target.value)}>
          <option value="">Barcha platformalar</option><option value="telegram">Telegram</option><option value="instagram">Instagram</option>
        </select>
      )}
    </div>
    {error && <p role="alert">{error}</p>}
    {!drafts && !error && <div className="aios-skeleton-list" role="status" aria-label="Qoralamalar yuklanmoqda"><div className="aios-skeleton-card" /><div className="aios-skeleton-card" /><div className="aios-skeleton-card" /></div>}
    {filtered?.length === 0 && <p>{drafts?.length ? 'Qidiruvga mos qoralama topilmadi.' : 'Qoralamalar hali yaratilmagan.'}</p>}
    {filtered?.map(draft => (
      <DraftRow
        key={draft.id}
        draft={draft}
        initiallyOpen={draftId === draft.id}
        showImages={images && draftId === draft.id}
        showCreative={creative && draftId === draft.id}
        hidePlatform={Boolean(channel)}
        isPublished={Boolean(publishedDraftIds?.has(draft.id))}
        onSaved={updated => setDrafts(items => items?.map(item => item.id === updated.id ? updated : item))}
      />
    ))}
  </section>;
}

const createPostKey = 'aios-v2-content-workflow-form';
const emptyForm: ProductionInput = { brandId: '', topic: '', channel: 'telegram', language: 'uz', media: 'auto' };
type PostForm = { input: ProductionInput; requestId?: string; workflowId?: string };
const activeTaskStatuses = ['QUEUED', 'WAITING_DEPENDENCY', 'RUNNING', 'DEFERRED'];
const taskNames: Record<string, string> = {
  'editorial-plan': 'Kontent rejasi',
  'editorial-copy': 'Post matni',
  'draft-image': 'Lokal rasm',
};

function restorePost(): PostForm {
  try {
    const value = localStorage.getItem(createPostKey);
    if (value) return JSON.parse(value) as PostForm;
  } catch { /* Storage can be unavailable. */ }
  return { input: emptyForm };
}

function persistPost(form: PostForm) {
  try { localStorage.setItem(createPostKey, JSON.stringify(form)); }
  catch { /* The current form remains usable. */ }
}

function CreatePost({ onDraft }: { onDraft: (draft: ContentDraft) => void }) {
  const [form, setForm] = useState(restorePost);
  const [brands, setBrands] = useState<{ id: string; name: string }[]>([]);
  const [workflow, setWorkflow] = useState<ProductionWorkflow>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [pollError, setPollError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [expanded, setExpanded] = useState(() => !!form.workflowId || !!form.requestId || !!form.input.topic);
  const onDraftRef = useRef(onDraft);
  const requestLock = useRef(false);
  const { input, workflowId } = form;
  const draftId = workflow?.draft?.id;
  const media = workflow?.draft?.recommendedMedia ?? input.media;
  const revision = workflow?.draft?.revision;

  useEffect(() => { onDraftRef.current = onDraft; }, [onDraft]);
  useEffect(() => {
    let mounted = true;
    void creativeProjects.brands().then(items => {
      if (!mounted) return;
      const real = items.filter(item => !isTestBrandName(item.name));
      const pool = real.length ? real : items;
      setBrands(pool);
      if (!form.input.brandId && pool[0]) {
        setForm(prev => (prev.input.brandId ? prev : { ...prev, input: { ...prev.input, brandId: pool[0].id } }));
      }
    }).catch(failure => { if (mounted) setError(failure.message); });
    return () => { mounted = false; };
  }, [form.input.brandId]);
  useEffect(() => {
    if (!workflowId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const state = await contentApi.workflow(workflowId!, controller.signal);
        if (controller.signal.aborted) return;
        setWorkflow(state);
        setPollError('');
        const retryable = state.tasks.some(task => activeTaskStatuses.includes(task.status) && task.detail !== 'A dependency requires review');
        if (!retryable) return;
      } catch (failure) {
        if (controller.signal.aborted) return;
        setPollError(failure instanceof Error ? failure.message : 'Ish jarayoni holatini yuklab bo‘lmadi.');
      }
      timer = setTimeout(() => void poll(), 5000);
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [workflowId, refresh]);
  useEffect(() => {
    if (!draftId) return;
    let mounted = true;
    void contentApi.get(draftId).then(draft => {
      if (mounted) onDraftRef.current(draft);
    }).catch(failure => { if (mounted) setError(failure.message); });
    return () => { mounted = false; };
  }, [draftId, revision]);

  function update(next: PostForm) {
    persistPost(next);
    setForm(next);
  }

  async function generate() {
    if (requestLock.current || !input.topic.trim() || !input.brandId) return;
    requestLock.current = true;
    setBusy(true);
    setError('');
    const requestId = form.requestId ?? crypto.randomUUID();
    update({ input, requestId });
    try {
      const result = await contentApi.generate({ ...input, requestId });
      update({ input, requestId, workflowId: result.workflowId });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Post tayyorlashni boshlashda xato.');
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  }

  async function retry(id: string) {
    if (requestLock.current) return;
    requestLock.current = true;
    setBusy(true);
    setError('');
    try {
      await contentApi.retry(id);
      setRefresh(value => value + 1);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Vazifani qayta boshlashda xato.');
    } finally {
      requestLock.current = false;
      setBusy(false);
    }
  }

  const change = (fields: Partial<ProductionInput>) => update({ input: { ...input, ...fields } });
  return <details className="create-post-panel" open={expanded} onToggle={event => setExpanded(event.currentTarget.open)}>
    <summary><Plus size={19} />Yangi post yaratish</summary>
    <div className="create-post-fields">
      <fieldset disabled={busy || !!workflowId}>
        <label>Brend<select aria-label="Brend" value={input.brandId} onChange={event => change({ brandId: event.target.value })}>
          <option value="">Brendni tanlang</option>
          {brands.map(brand => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
        </select></label>
        <label>Platforma<select value={input.channel} onChange={event => {
          const channel = event.target.value as ProductionInput['channel'];
          change({ channel, media: channel === 'instagram' && input.media === 'text' ? 'auto' : input.media });
        }}><option value="telegram">Telegram</option><option value="instagram">Instagram</option></select></label>
        <label>Til<select value={input.language} onChange={event => change({ language: event.target.value as ProductionInput['language'] })}>
          <option value="uz">O‘zbek</option><option value="en">Inglizcha</option>
        </select></label>
        <label>Media<select aria-label="Media" value={input.media} onChange={event => change({ media: event.target.value as ProductionInput['media'] })}>
          <option value="auto">Avtomatik</option><option value="text" disabled={input.channel === 'instagram'}>Faqat matn</option>
          <option value="image">Original grafik</option><option value="source-image">Manba rasmi</option><option value="ai-image">AI rasmi</option><option value="carousel">Carousel</option><option value="video">Video</option>
        </select></label>
        <label>Post mavzusi<textarea aria-label="Post mavzusi" rows={3} maxLength={400} value={input.topic} onChange={event => change({ topic: event.target.value })} /></label>
        <button className="ui-button ui-button--primary" disabled={!input.brandId || !input.topic.trim()} onClick={() => void generate()}>Post yaratish</button>
      </fieldset>
      {(error || pollError) && <p role="alert">{error || pollError}</p>}
      {workflowId && <div aria-live="polite">
        {!workflow && <p>Ish jarayoni holati yuklanmoqda…</p>}
        {workflow?.blockers.map(blocker => <p key={blocker}>{blocker} <Link to="/settings">Sozlamalar</Link></p>)}
        {workflow && <div className="work-progress">
          <progress aria-label="Post tayyorlash bosqichlari" max={workflow.tasks.length || 1} value={workflow.tasks.filter(task => task.status === 'COMPLETED').length} />
          <small>{workflow.tasks.filter(task => task.status === 'COMPLETED').length} / {workflow.tasks.length} bosqich tayyor</small>
        </div>}
        {workflow?.tasks.map(task => <div key={task.id}>
          <strong>{taskNames[task.key] ?? task.key}</strong>
          <span> · {task.key !== 'draft-image' && `${workflow.agents.find(agent => agent.id === task.agentId)?.name ?? 'Agent'} · `}{taskStatus(task.status)}</span>
          {task.detail && <p>{taskMessage(task.detail)}</p>}
          {task.blockers?.map((blocker, index) => <p key={index}>{blocker}</p>)}
          {task.recommendedAction && <p>{task.recommendedAction}</p>}
          {task.status === 'DEFERRED' && <p>Keyingi urinish {new Date(task.runAt).toLocaleString('uz-UZ')}</p>}
          {['FAILED', 'DEFERRED', 'INTERRUPTED', 'PAUSED'].includes(task.status) && task.attempts < workflow.limits.attempts &&
            <button disabled={busy} onClick={() => void retry(task.id)}>Qayta urinish</button>}
        </div>)}
        {draftId && <Link to={`/studio?draft=${draftId}`}>Qoralamani ochish</Link>}
        {draftId && (media === 'carousel' || media === 'video') &&
          <p><Link to={`${media === 'video' ? '/studio/video?' : '/studio?view=carousel&'}sourceDraft=${draftId}&brandId=${input.brandId}&platform=${input.channel}&language=${input.language}`}>Qoralamadan {media} tayyorlash</Link></p>}
        <button disabled={busy} onClick={() => { setWorkflow(undefined); setError(''); setPollError(''); update({ input: { ...input, topic: '' } }); }}>Yana post yaratish</button>
      </div>}
    </div>
  </details>;
}

function TelegramSpoiler({ children }: { children: ReactNode }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <span
      className={`tg-spoiler ${revealed ? 'is-revealed' : ''}`}
      role="button"
      tabIndex={0}
      title={revealed ? 'Yashirish' : 'Ko‘rish uchun bosing'}
      onClick={() => setRevealed((v) => !v)}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          setRevealed((v) => !v);
        }
      }}
    >
      {children}
    </span>
  );
}

function decodeBasicEntities(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}

function renderTelegramNodes(input: string, keyPrefix = 'tg'): ReactNode[] {
  const nodes: ReactNode[] = [];
  const tagRe = /<(b|i|u|s|code|tg-spoiler)>([\s\S]*?)<\/\1>|<a\s+href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let lastIndex = 0;
  let idx = 0;
  let match: RegExpExecArray | null;
  while ((match = tagRe.exec(input)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(decodeBasicEntities(input.slice(lastIndex, match.index)));
    }
    const key = `${keyPrefix}-${idx++}`;
    if (match[1]) {
      const tag = match[1].toLowerCase();
      const inner = renderTelegramNodes(match[2], key);
      if (tag === 'b') nodes.push(<strong key={key}>{inner}</strong>);
      else if (tag === 'i') nodes.push(<em key={key}>{inner}</em>);
      else if (tag === 'u') nodes.push(<u key={key}>{inner}</u>);
      else if (tag === 's') nodes.push(<s key={key}>{inner}</s>);
      else if (tag === 'code') nodes.push(<code key={key} className="tg-code">{inner}</code>);
      else if (tag === 'tg-spoiler') nodes.push(<TelegramSpoiler key={key}>{inner}</TelegramSpoiler>);
    } else if (match[3]) {
      nodes.push(
        <a key={key} href={match[3]} target="_blank" rel="noopener noreferrer" className="tg-link">
          {renderTelegramNodes(match[4], key)}
        </a>,
      );
    }
    lastIndex = tagRe.lastIndex;
  }
  if (lastIndex < input.length) {
    nodes.push(decodeBasicEntities(input.slice(lastIndex)));
  }
  return nodes;
}

function TelegramHtmlPreview({ text }: { text: string }) {
  if (!text.trim()) {
    return <p className="tg-preview-placeholder">Post matni shu yerda ko‘rinadi.</p>;
  }
  return <div className="tg-preview-text">{renderTelegramNodes(text)}</div>;
}

function previewClock(iso?: string): string {
  const date = iso && Number.isFinite(Date.parse(iso)) ? new Date(iso) : new Date();
  return new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'Asia/Tashkent',
  }).format(date);
}

function DraftCard({
  draft,
  onSaved,
  showCreative,
  showImages,
  hidePlatform,
}: {
  draft: ContentDraft;
  showCreative: boolean;
  showImages: boolean;
  hidePlatform?: boolean;
  onSaved: (draft: ContentDraft) => void;
}) {
  const [image, setImage] = useState('');
  const [hasVideo, setHasVideo] = useState(false);
  const [polishMode, setPolishMode] = useState<'clean' | 'editorial'>('clean');
  const [polishing, setPolishing] = useState(false);
  const [readiness, setReadiness] = useState('');
  const [realPickerOpen, setRealPickerOpen] = useState(false);
  const [realSearching, setRealSearching] = useState(false);
  const [realCandidates, setRealCandidates] = useState<RealMediaCandidate[]>([]);
  const [attachingUrl, setAttachingUrl] = useState('');
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const quickUploadRef = useRef<HTMLInputElement>(null);
  const editKey = 'post:' + draft.id;
  const [edit, setEdit] = useState(() => {
    const stored = readLocalEdit<string>(editKey);
    return typeof stored?.value === 'string' && stored.value !== draft.text ? stored : { revision: draft.revision, value: draft.text };
  });
  const text = edit.value;
  const dirty = text !== draft.text;
  const [storageOk, setStorageOk] = useState(true);
  const [saved, setSaved] = useState(false);
  const [samplePlatform, setSamplePlatform] = useState<PublishPlatform>();
  function changeText(value: string, revision = dirty ? edit.revision : draft.revision) {
    setEdit({ value, revision });
    setSaved(false);
    setStorageOk(writeLocalEdit(editKey, revision, value !== draft.text ? value : undefined));
  }
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [manualPlatform, setManualPlatform] = useState<PublishPlatform>('telegram');
  const [publication, setPublication] = useState<PublicationRecord>();
  const [preview, setPreview] = useState<{
    target: string;
    name: string;
    caption: string;
    revision: number;
    kind: string;
    retry?: { publicationId: string; attemptId: string };
  }>();
  const lock = useRef(false);
  const publishPlatform: PublishPlatform = draft.platform === 'instagram'
    ? 'instagram'
    : draft.platform === 'telegram'
      ? 'telegram'
      : manualPlatform;

  useEffect(() => {
    let cancelled = false;
    setHasVideo(false);
    setImage('');
    if (!draft.activeImageId && draft.format === 'text') return;
    let url = '';
    async function loadPreviewMedia() {
      if (draft.activeImageId) {
        const assetsState = await imageAssetApi.inspect(draft.id).catch(() => null);
        if (cancelled) return;
        const active = assetsState?.assets.find((a) => a.id === draft.activeImageId && a.status === 'READY');
        if (active && (active.provider === 'real-video' || active.detail?.startsWith('Real video'))) {
          setHasVideo(true);
          return;
        }
        if (active) {
          setPolishMode(
            active.provider === 'real-photo-editorial' ||
              Boolean(active.detail?.includes('Jurnal kartasi'))
              ? 'editorial'
              : 'clean',
          );
        }
      }
      contentApi.image(draft.id).then(blob => {
        if (cancelled) return;
        url = URL.createObjectURL(blob);
        setImage(url);
      }).catch(() => undefined);
    }
    void loadPreviewMedia();
    return () => { cancelled = true; if (url) URL.revokeObjectURL(url); };
  }, [draft.id, draft.format, draft.activeImageId, draft.revision]);

  function wrapFormat(tag: 'b' | 'i' | 'code' | 'tg-spoiler') {
    const el = textareaRef.current;
    if (!el) return;
    const start = el.selectionStart ?? text.length;
    const end = el.selectionEnd ?? text.length;
    const selected = text.slice(start, end) || 'matn';
    const wrapped = `<${tag}>${selected}</${tag}>`;
    const next = text.slice(0, start) + wrapped + text.slice(end);
    changeText(next);
    window.setTimeout(() => {
      el.focus();
      el.setSelectionRange(start + tag.length + 2, start + tag.length + 2 + selected.length);
    }, 0);
  }

  async function quickSearchRealMedia() {
    setRealPickerOpen(true);
    setRealSearching(true);
    setError('');
    try {
      const found = await imageAssetApi.searchRealMedia({
        query: draft.topic,
        sourceUrls: draft.sourceUrls ?? [],
        mediaType: 'all',
      });
      setRealCandidates(found);
      if (!found.length) setReadiness('Real media topilmadi. Fayl yuklashingiz yoki AI rasm yaratishingiz mumkin.');
    } catch {
      setError('Real media qidiruvida xatolik yuz berdi.');
    } finally {
      setRealSearching(false);
    }
  }

  async function quickAttachReal(candidate: RealMediaCandidate) {
    setAttachingUrl(candidate.url);
    setBusy(true);
    setError('');
    setReadiness('');
    try {
      await imageAssetApi.attachRealMedia(draft.id, {
        url: candidate.url,
        mediaType: candidate.mediaType,
        sourceLabel: candidate.sourceBadge,
      });
      onSaved(await contentApi.get(draft.id));
      setReadiness(`${candidate.sourceBadge} biriktirildi ✓`);
      setRealPickerOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Real media biriktirib bo‘lmadi.');
    } finally {
      setAttachingUrl('');
      setBusy(false);
    }
  }

  async function quickUploadFile(file: File | undefined) {
    if (!file || busy) return;
    setBusy(true);
    setError('');
    setReadiness('');
    try {
      const res = await imageAssetApi.uploadMedia(draft.id, file);
      onSaved(await contentApi.get(draft.id));
      setReadiness(`${res.mediaType === 'video' ? 'Video' : 'Rasm'} yuklandi ✓`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Faylni yuklab bo‘lmadi.');
    } finally {
      setBusy(false);
      if (quickUploadRef.current) quickUploadRef.current.value = '';
    }
  }

  async function quickSwitchPolish(mode: 'clean' | 'editorial') {
    if (busy || polishing) return;
    setPolishing(true);
    setError('');
    setReadiness('');
    try {
      await imageAssetApi.polishPhoto(draft.id, { mode });
      setPolishMode(mode);
      onSaved(await contentApi.get(draft.id));
      setReadiness(mode === 'editorial' ? 'Jurnal kartasi qo‘llandi ✓' : 'Toza kadr qo‘llandi ✓');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Rasm uslubini o‘zgartirib bo‘lmadi.');
    } finally {
      setPolishing(false);
    }
  }

  async function quickGenerateAi() {
    if (busy) return;
    setBusy(true);
    setError('');
    setReadiness('');
    try {
      const asset = await imageAssetApi.prepare(draft.id, {
        requestId: crypto.randomUUID(),
        expectedRevision: draft.revision,
        kind: 'GENERATED',
      });
      if (asset.status === 'READY') {
        onSaved(await contentApi.get(draft.id));
        setReadiness('AI rasm yaratildi ✓');
      } else {
        setError(asset.detail ?? 'AI rasm yaratilmadi.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI rasm yaratishda xatolik.');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const updated = await contentApi.update(draft.id, text, draft.revision);
      setEdit({ value: updated.text, revision: updated.revision });
      writeLocalEdit(editKey, updated.revision);
      setSaved(true);
      onSaved(updated);
    }
    catch (failure) { setError(apiFeedback(failure, 'Matn saqlanmadi. Ulanishni tekshirib, qayta urinib ko‘ring.')); }
    finally { lock.current = false; setBusy(false); }
  }

  async function publicationAction(mode: 'text' | 'image') {
    if (lock.current || !draft.platform) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setReadiness('');
    try {
      await publishingApi.setMedia(draft.id, draft.revision, mode);
      onSaved(await contentApi.get(draft.id));
      setReadiness('Nashr formati saqlandi.');
    } catch (error) { setError(error instanceof Error ? error.message : 'Nashrni tayyorlab bo‘lmadi.'); }
    finally { lock.current = false; setBusy(false); }
  }

  async function preparePublish() {
    if (lock.current || text !== draft.text) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setPreview(undefined);
    try {
      const [target, policy, history] = await Promise.all([
        publishingApi.target(publishPlatform),
        publishingApi.policy(),
        publishingApi.history(draft.id),
      ]);
      const targetId = publishPlatform === 'telegram'
        ? target.channelId
        : target.account?.id;
      if (!targetId) throw new Error('Platforma ulanmagan.');
      const existing = history.find(item => item.platform === publishPlatform && item.targetId === targetId);
      setPublication(existing);
      const attempt = existing?.attempts?.[0];
      const canRetry = existing?.status === 'FAILED' && existing.draftRevision === draft.revision && attempt?.retryable === true;
      if (existing && !canRetry) return;
      if (policy.emergencyStop) throw new Error('Favqulodda to‘xtatish faol.');
      if (!target.connected || !target.publishingEnabled || (publishPlatform === 'telegram' && !target.canPublish)) {
        throw new Error('Nashr qilish ruxsati yo‘q.');
      }
      const media = await publishingApi.preflight(draft.id, publishPlatform);
      setPreview({
        target: targetId,
        name: publishPlatform === 'telegram'
          ? target.channel ?? targetId
          : `@${target.account?.username ?? targetId}`,
        caption: media.caption,
        revision: draft.revision,
        kind: media.kind,
        retry: canRetry && existing && attempt
          ? { publicationId: existing.id, attemptId: attempt.id }
          : undefined,
      });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Nashrni tekshirib bo‘lmadi.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  async function confirmPublish() {
    if (!preview || lock.current || preview.revision !== draft.revision || text !== draft.text) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const result = preview.retry
        ? await publishingApi.retry(preview.retry.publicationId, preview.retry.attemptId)
        : await publishingApi.publish(draft.id, publishPlatform, preview.revision, preview.target);
      setPublication(result);
    } catch (failure) {
      setError(`${failure instanceof Error ? failure.message : 'Nashr xatosi.'} Qayta yuborishdan oldin nashr holatini tekshiring.`);
    } finally {
      setPreview(undefined);
      lock.current = false;
      setBusy(false);
    }
  }

  async function toggleHold() {
    if (lock.current || text !== draft.text) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setPreview(undefined);
    try {
      const result = await contentApi.hold(draft.id, !draft.automaticHold, draft.revision);
      onSaved({ ...draft, automaticHold: result.automaticHold, revision: result.revision });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Avtomatik nashr sozlamasi saqlanmadi.');
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }

  const activePreviewPlatform = hidePlatform || draft.platform ? publishPlatform : (samplePlatform ?? publishPlatform);

  return <article className="content-draft-card">
    <div className="post-editor-grid">
      <div className="post-copy">
        <div className="draft-copy-head">
          <label htmlFor={`copy-${draft.id}`}>Post matni</label>
          <div className="draft-fmt-bar" role="toolbar" aria-label="Matn formatlash">
            <button type="button" className="draft-fmt-pill" title="Qalin (Bold)" onClick={() => wrapFormat('b')}><strong>B</strong></button>
            <button type="button" className="draft-fmt-pill" title="Kursiv (Italic)" onClick={() => wrapFormat('i')}><em>I</em></button>
            <button type="button" className="draft-fmt-pill" title="Kod (Code)" onClick={() => wrapFormat('code')}>Code</button>
            <button type="button" className="draft-fmt-pill" title="Yashirin matn (Spoiler)" onClick={() => wrapFormat('tg-spoiler')}>Spoiler</button>
          </div>
        </div>
        <textarea
          ref={textareaRef}
          id={`copy-${draft.id}`}
          className="draft-compact-textarea"
          aria-label={`Matnni tahrirlash · ${draft.topic}`}
          value={text}
          rows={7}
          maxLength={12000}
          disabled={busy}
          onChange={e => changeText(e.target.value)}
        />
        <div className="draft-primary-bar">
          {dirty ? (
            <button
              type="button"
              className="ui-button ui-button--primary"
              disabled={busy || !text.trim() || edit.revision !== draft.revision}
              onClick={() => void save()}
            >
              Saqlash
            </button>
          ) : (!draft.platform || draft.platform === 'telegram' || draft.platform === 'instagram') ? (
            <button
              type="button"
              className="ui-button ui-button--primary"
              disabled={busy}
              onClick={() => void preparePublish()}
            >
              {busy ? 'Bajarilmoqda…' : 'Nashr qilish'}
            </button>
          ) : null}

          <input
            ref={quickUploadRef}
            hidden
            type="file"
            accept="image/png,image/jpeg,image/webp,video/mp4"
            onChange={(e) => void quickUploadFile(e.target.files?.[0])}
          />

          <details className="draft-actions-menu">
            <summary className="studio-btn studio-btn--sm" aria-label="Qo‘shimcha amallar">
              ⋯ Amallar
            </summary>
            <div className="draft-actions-popover" role="menu">
              <button type="button" role="menuitem" disabled={busy || realSearching} onClick={() => void quickSearchRealMedia()}>
                <Search size={13} aria-hidden="true" />
                {realSearching ? 'Qidirilmoqda…' : 'Real rasm / video topish'}
              </button>
              <button type="button" role="menuitem" disabled={busy} onClick={() => quickUploadRef.current?.click()}>
                <Upload size={13} aria-hidden="true" />
                Rasm / video almashtirish
              </button>
              <button type="button" role="menuitem" disabled={busy} onClick={() => void quickGenerateAi()}>
                <Sparkles size={13} aria-hidden="true" />
                AI rasm yaratish
              </button>
              {!draft.publishingTextOnly && !hasVideo && image && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={busy || polishing}
                  onClick={() => void quickSwitchPolish(polishMode === 'clean' ? 'editorial' : 'clean')}
                >
                  <ImageIcon size={13} aria-hidden="true" />
                  {polishing
                    ? 'Tayyorlanmoqda…'
                    : polishMode === 'clean'
                      ? 'Pro-edit: Jurnal kartasi'
                      : 'Pro-edit: Toza kadr'}
                </button>
              )}
              {draft.platform === 'telegram' && (
                <button
                  type="button"
                  role="menuitem"
                  disabled={busy}
                  onClick={() => void publicationAction(draft.publishingTextOnly ? 'image' : 'text')}
                >
                  <FileText size={13} aria-hidden="true" />
                  {draft.publishingTextOnly ? 'Rasm bilan rejimga o‘tish' : 'Faqat matn rejimi'}
                </button>
              )}
              <button type="button" role="menuitem" disabled={busy || dirty} onClick={() => void toggleHold()}>
                {draft.automaticHold ? '▶️ Avto-nashrga ruxsat berish' : '⏸️ Avto-nashrni pauza qilish'}
              </button>
              {dirty && (
                <button type="button" role="menuitem" disabled={busy} onClick={() => changeText(draft.text, draft.revision)}>
                  ↩️ O‘zgarishlarni bekor qilish
                </button>
              )}
            </div>
          </details>

          <small role="status" className="draft-save-meta">
            {saved ? 'Saqlandi ✓' : dirty ? (storageOk ? 'Saqlanmagan' : 'Brauzerda saqlab bo‘lmadi') : `v${draft.revision}`}
          </small>
        </div>

        {dirty && edit.revision !== draft.revision && <div className="post-conflict" role="alert">
          Serverdagi matn yoki media yangilangan. Quyidagi nusxani solishtiring.
          <details><summary>Serverdagi matn</summary><p>{draft.text}</p></details>
          <button type="button" disabled={busy} onClick={() => changeText(text, draft.revision)}>Tahririmni joriy versiyaga qo‘llash</button>
        </div>}

        {realPickerOpen && (
          <div className="draft-inline-picker">
            {realSearching ? (
              <p className="panel-note" role="status">Real rasm va videolar qidirilmoqda…</p>
            ) : realCandidates.length === 0 ? (
              <p className="panel-note">Mos real media topilmadi.</p>
            ) : (
              <div className="rm-picker-grid">
                {realCandidates.map((item) => (
                  <article key={item.url} className="rm-candidate-card">
                    <div className="rm-thumb-wrap">
                      {item.mediaType === 'video' ? (
                        <video src={item.previewUrl} muted playsInline preload="metadata" className="rm-thumb" />
                      ) : (
                        <img src={item.previewUrl} alt={item.title ?? item.sourceBadge} className="rm-thumb" />
                      )}
                      <span className={`rm-type-badge rm-type-badge--${item.mediaType}`}>
                        {item.mediaType === 'video' ? <Film size={10} /> : <ImageIcon size={10} />}
                        {item.mediaType === 'video' ? 'Video' : 'Rasm'}
                      </span>
                      <span className="rm-source-badge">{item.sourceBadge}</span>
                    </div>
                    <button
                      type="button"
                      className="studio-btn studio-btn--sm rm-attach-btn"
                      disabled={busy}
                      onClick={() => void quickAttachReal(item)}
                    >
                      <Check size={12} aria-hidden="true" />
                      {attachingUrl === item.url ? 'Yuklanmoqda…' : 'Biriktirish'}
                    </button>
                  </article>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Real Telegram / Instagram Live Post Preview Bubble */}
      <div className="post-preview" data-platform={activePreviewPlatform}>
        <div className="post-preview-toolbar">
          <BrandIcon brand={activePreviewPlatform} size={22} />
          <span className="tg-preview-label">Ko‘rinish</span>
          {!hidePlatform && !draft.platform && (
            <select aria-label="Ko‘rinish platformasi" value={activePreviewPlatform} onChange={e => setSamplePlatform(e.target.value as PublishPlatform)}>
              <option value="telegram">Telegram</option><option value="instagram">Instagram</option>
            </select>
          )}
        </div>
        <div className="tg-preview-bubble">
          {!draft.publishingTextOnly && (
            hasVideo ? (
              <video
                controls
                playsInline
                className="tg-bubble-media"
                src={`/api/creative/drafts/${encodeURIComponent(draft.id)}/video?r=${draft.revision}`}
              />
            ) : image ? (
              <img src={image} alt={draft.topic} className="tg-bubble-media" />
            ) : activePreviewPlatform === 'instagram' ? (
              <p className="tg-preview-placeholder">Instagram uchun rasm yoki video biriktiring.</p>
            ) : null
          )}
          <div className="tg-bubble-content">
            <div className="tg-bubble-brand">{draft.brand}</div>
            <TelegramHtmlPreview text={text} />
            <div className="tg-bubble-footer">
              <span>{previewClock(draft.updatedAt)}</span>
            </div>
          </div>
        </div>
        {!draft.publishingTextOnly && !hasVideo && image && (
          <div className="rm-polish-seg rm-polish-seg--preview" role="group" aria-label="Rasm uslubi">
            <button
              type="button"
              className={`rm-polish-btn ${polishMode === 'clean' ? 'is-active' : ''}`}
              disabled={busy || polishing}
              aria-pressed={polishMode === 'clean'}
              onClick={() => void quickSwitchPolish('clean')}
            >
              Toza kadr
            </button>
            <button
              type="button"
              className={`rm-polish-btn ${polishMode === 'editorial' ? 'is-active' : ''}`}
              disabled={busy || polishing}
              aria-pressed={polishMode === 'editorial'}
              onClick={() => void quickSwitchPolish('editorial')}
            >
              {polishing ? 'Tayyorlanmoqda…' : 'Jurnal kartasi'}
            </button>
          </div>
        )}
      </div>
    </div>
    {error && <p role="alert" className="panel-note" data-tone="danger">{error}</p>}
    {readiness && <p role="status" className="panel-note" data-tone="success">{readiness}</p>}
    <ImageAssetPanel draft={draft} initiallyOpen={showImages} onSaved={onSaved} />
    <VisualBriefPanel draftId={draft.id} initiallyOpen={showCreative} />
    {(!draft.platform || draft.platform === 'telegram' || draft.platform === 'instagram') && (publication || preview || !draft.platform) && <section className="publish-panel">
      {!draft.platform && (
        <div className="publish-panel-actions">
          <select aria-label="Nashr platformasi" value={publishPlatform} disabled={busy} onChange={event => {
            setManualPlatform(event.target.value as PublishPlatform);
            setPreview(undefined);
            setPublication(undefined);
          }}>
            <option value="telegram">Telegram</option>
            <option value="instagram">Instagram</option>
          </select>
        </div>
      )}
      {publication && <div className="publication-result" data-status={publication.status} role="status">
        <strong>{publication.status === 'PUBLISHED' ? 'Nashr qilingan' : publication.status === 'UNCERTAIN' ? 'Natijani platformada tekshiring' : taskStatus(publication.status)}</strong>
        {publication.externalId && <small>ID: {publication.externalId}</small>}
        {publication.attempts?.[0]?.reason && <small>{publication.attempts[0].reason}</small>}
      </div>}
      {publication?.status === 'UNCERTAIN' && <p>Avval platformada post chiqqanini tekshiring. Avtomatik qayta yuborilmaydi.</p>}
      {preview && preview.revision === draft.revision && text === draft.text && <div className="publication-preview">
        <strong>{preview.name}</strong>
        <small>{preview.target} · {preview.kind}</small>
        <p>{preview.caption}</p>
        <button className="publish-confirm" disabled={busy} onClick={() => void confirmPublish()}>
          {preview.retry ? 'Qayta nashrni tasdiqlash' : 'Nashr qilishni tasdiqlash'}
        </button>
      </div>}
    </section>}
    {!!draft.sourceUrls?.length && <details>
      <summary>Ma’lumot manbalari</summary>
      <ul>{draft.sourceUrls.map(url => <li key={url}>{url}</li>)}</ul>
    </details>}
  </article>;
}

type DraftRowProps = {
  draft: ContentDraft;
  initiallyOpen: boolean;
  showCreative: boolean;
  showImages: boolean;
  onSaved: (draft: ContentDraft) => void;
};

function DraftRow({
  draft,
  initiallyOpen,
  showCreative,
  showImages,
  hidePlatform,
  isPublished,
  onSaved,
}: DraftRowProps & { hidePlatform?: boolean; isPublished?: boolean }) {
  const [expanded, setExpanded] = useState(initiallyOpen);
  const [mounted, setMounted] = useState(initiallyOpen);

  function toggle() {
    setMounted(true);
    setExpanded(value => !value);
  }

  const hasMedia = Boolean(draft.activeImageId || draft.publishingTaskId);

  return <article className="draft-row">
    <button type="button" className="draft-row-header" aria-expanded={expanded} onClick={toggle}>
      {draft.platform === 'telegram' || draft.platform === 'instagram'
        ? <BrandIcon brand={draft.platform} size={32} />
        : <FileText size={28} color="#a78bfa" />}
      <div className="draft-row-title">
        <strong>{draft.topic}</strong>
        <small>
          {draft.brand}
          {!hidePlatform && ` · ${draft.platform === 'telegram' ? 'Telegram' : draft.platform === 'instagram' ? 'Instagram' : 'Platforma tanlanmagan'}`}
          {' · '}
          {formatUzDate(draft.updatedAt)}
        </small>
      </div>
      <span className="draft-row-badges">
        {isPublished ? (
          <span className="studio-chip studio-chip--ok">Joylangan</span>
        ) : draft.automaticHold ? (
          <span className="studio-chip studio-chip--warn">Pauza</span>
        ) : hasMedia || draft.publishingTextOnly ? (
          <span className="studio-chip studio-chip--blue">Rejada</span>
        ) : (
          <span className="studio-chip studio-chip--muted">Draft</span>
        )}
        <span className="studio-chip studio-chip--muted">{formatUzDate(draft.updatedAt)}</span>
      </span>
      <ChevronRight size={18} className={expanded ? 'draft-chevron-open' : ''} />
    </button>
    {mounted && <div className="draft-row-body" hidden={!expanded}>
      <DraftCard draft={draft} showCreative={showCreative} showImages={showImages} hidePlatform={hidePlatform} onSaved={onSaved} />
    </div>}
  </article>;
}
