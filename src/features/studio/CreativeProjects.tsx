import { assetKinds, imageAssetApi, type DraftImageAsset } from '../../services/imageAssetApi';
import { readLocalEdit, writeLocalEdit } from '../../services/localEdits';
import { taskMessage, taskStatus } from '../../components/common/taskFeedback';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useOwnerSession } from '../../services/apiClient';
import { publishingApi } from '../../services/publishingApi';
import { contentApi, type ContentDraft } from '../../services/contentApi';
import {
  creativeProjects as api, type Brand, type CarouselSpec, type Cue, type Project,
  type ProjectDetail, type ProjectKind, type Stage, type VideoSpec,
} from '../../services/creativeProjectApi';
import { useAtlasDraftStore } from '../atlas/useAtlasDraftStore';

import { ReelsStudio } from './ReelsStudio';
import { RealVideoRemixer } from './RealVideoRemixer';

const message = (error: unknown) => error instanceof Error ? error.message : 'Studio request failed';

export function CreativeProjects({ kind }: { kind?: ProjectKind }) {
  const authorized = useOwnerSession();
  return authorized ? <Projects kind={kind} /> : <p>Media loyihalarini ochish uchun Sozlamalarda ish maydoniga ulaning.</p>;
}

function Projects({ kind }: { kind?: ProjectKind }) {
  const [projects, setProjects] = useState<Project[]>();
  const [brands, setBrands] = useState<Brand[]>([]);
  const [drafts, setDrafts] = useState<ContentDraft[]>([]);
  const [capabilities, setCapabilities] = useState<Awaited<ReturnType<typeof api.capabilities>>>();
  const [archived, setArchived] = useState(false);
  const [search, setSearch] = useState('');
  const [platform, setPlatform] = useState('');
  const [params, setParams] = useSearchParams();
  const selected = params.get('project') ?? '';
  const videoMode = params.get('videoMode') === 'remix' ? 'remix' : 'flow';
  function setVideoMode(mode: 'flow' | 'remix') {
    const next = new URLSearchParams(params);
    if (mode === 'remix') next.set('videoMode', mode);
    else next.delete('videoMode');
    setParams(next);
  }
  function setSelected(projectId: string) {
    const next = new URLSearchParams(params);
    if (projectId) next.set('project', projectId);
    else next.delete('project');
    setParams(next);
  }
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const sourceDraft = params.get('sourceDraft') ?? '';
  const [brandId, setBrandId] = useState(params.get('brandId') ?? '');
  const [mode, setMode] = useState(sourceDraft ? 'draft' : 'upload');

  useEffect(() => {
    let active = true;
    void Promise.all([api.list(archived), api.brands(), contentApi.list(), api.capabilities()])
      .then(([items, profiles, existingDrafts, status]) => {
        if (!active) return;
        setProjects(items);
        setBrands(profiles);
        setDrafts(existingDrafts);
        setCapabilities(status);
        const draft = existingDrafts.find(item => item.id === sourceDraft);
        setBrandId(current => current || profiles.find(profile => profile.name === draft?.brand)?.id || profiles[0]?.id || '');
      }).catch(error => { if (active) setError(message(error)); });
    return () => { active = false; };
  }, [archived, sourceDraft]);

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (lock.current) return;
    const form = new FormData(event.currentTarget);
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      const autoPlan = kind === 'carousel' && form.get('autoPlan') === 'on';
      form.delete('autoPlan');
      const fields = Object.fromEntries(form);
      const project = kind === 'video' && mode === 'upload'
        ? await api.create(form, true)
        : await api.create({ ...fields, kind });
      setProjects(items => [project, ...(items ?? [])]);
      try {
        if (autoPlan) await api.queue(project.id, 'carousel', null, 0);
      } finally {
        setSelected(project.id);
      }
    } catch (error) { setError(message(error)); }
    finally { lock.current = false; setBusy(false); }
  }

  const filtered = projects?.filter(project => (!kind || project.kind === kind) && (!platform || project.platform === platform) &&
    project.title.toLowerCase().includes(search.trim().toLowerCase()));
  const activeProject = projects?.find(project => project.id === selected);
  const activeDraft = drafts.find(draft => draft.id === sourceDraft);
  const legacyContent = <>
    {kind === 'video' && capabilities && <div className="video-legacy-status">
      <span className={`reels-badge ${capabilities.ffmpeg && capabilities.ffprobe ? 'reels-badge--emerald' : 'reels-badge--warn'}`}>
        {capabilities.ffmpeg && capabilities.ffprobe ? 'FFmpeg tayyor' : 'FFmpeg / FFprobe topilmadi'}
      </span>
      {capabilities.whisper && <span className="reels-badge reels-badge--emerald">Whisper tayyor</span>}
      {capabilities.cloudTranscribe && <span className="reels-badge">Gemini transkripsiya</span>}
      {capabilities.tts && <span className="reels-badge">Gemini ovoz</span>}
      {!capabilities.scheduler && <span className="reels-badge reels-badge--warn">Rejalashtiruvchi o‘chiq</span>}
    </div>}
    {kind && !archived && <details className={kind === 'video' ? 'video-legacy-add' : undefined} open={sourceDraft ? true : undefined}>
      <summary className={kind === 'video' ? 'studio-btn video-legacy-add-btn' : undefined}>
        {kind === 'video' ? 'Video yoki audio qo‘shish' : 'Yangi carousel'}
      </summary>
      <form className="studio-fields" onSubmit={create}>
        <label>Title<input name="title" required maxLength={120} /></label>
        <label>Brand<select name="brandId" required value={brandId} onChange={event => setBrandId(event.target.value)}>
          <option value="">Select a brand</option>
          {brands.map(brand => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
        </select></label>
        <label>Platform<select name="platform" defaultValue={params.get('platform') ?? 'instagram'}><option value="instagram">Instagram</option><option value="telegram">Telegram</option><option value="linkedin">LinkedIn</option></select></label>
        <label>Language<select name="language" defaultValue={params.get('language') ?? 'uz'}><option value="uz">Uzbek</option><option value="en">English</option></select></label>
        {kind === 'video' && <label>Source<select value={mode} onChange={event => setMode(event.target.value)}>
          <option value="upload">Upload video or podcast audio</option><option value="inbox">Studio inbox</option><option value="draft">Draft image</option>
        </select></label>}
        {(kind === 'carousel' || mode === 'draft') && <label>Draft<select name="draftId" defaultValue={sourceDraft} required={mode === 'draft'}>
          <option value="">Select a draft</option>
          {drafts.filter(draft => draft.brand === brands.find(brand => brand.id === brandId)?.name && (mode !== 'draft' || draft.activeImageId))
            .map(draft => <option key={draft.id} value={draft.id}>{draft.topic}</option>)}
        </select></label>}
        {kind === 'video' && mode !== 'draft' && <>
          {mode === 'upload' ? <label>Video or audio file<input name="video" type="file" required accept=".mp4,.mov,.mp3,.m4a,.wav" /></label>
            : <label>Inbox filename<input name="filename" required placeholder="podcast.mp3" /></label>}
          <label>Rights or license<input name="rights" required maxLength={500} /></label>
          <label>Source URL<input name="reference" type="url" /></label>
          <label><input name="authorized" type="checkbox" value="true" required /> I have permission to edit and reuse this media</label>
        </>}
        {kind === 'carousel' && <label><input type="checkbox" name="autoPlan" defaultChecked /> Atlas orqali slaydlarni rejalash</label>}
        <button disabled={busy || !brandId}>{busy ? 'Saqlanmoqda…' : 'Loyiha yaratish'}</button>
      </form>
    </details>}
    <div className={kind === 'video' ? 'video-legacy-filters' : 'studio-actions'}>
      <input aria-label="Loyihalarni qidirish" placeholder="Loyiha nomi" value={search} onChange={event => setSearch(event.target.value)} />
      <select aria-label="Platforma bo‘yicha saralash" value={platform} onChange={event => setPlatform(event.target.value)}>
        <option value="">Barcha platformalar</option><option value="instagram">Instagram</option><option value="telegram">Telegram</option><option value="linkedin">LinkedIn</option>
      </select>
      <label className={kind === 'video' ? 'video-legacy-check' : undefined}>
        <input type="checkbox" checked={archived} onChange={event => { setSelected(''); setArchived(event.target.checked); }} /> Arxivlangan
      </label>
    </div>
    {error && <p role="alert">{error}</p>}
    <div className={`studio-project-layout${kind === 'video' && !selected ? ' studio-project-layout--single' : ''}`}>
      <div className="studio-library">
        {!projects && !error && <p role="status">Loyihalar yuklanmoqda…</p>}
        {filtered?.length === 0 && <p>Loyiha topilmadi.</p>}
        {filtered?.map(project =>
          <button
            type="button"
            className={kind === 'video' ? 'video-legacy-card' : undefined}
            aria-pressed={project.id === selected}
            key={project.id}
            onClick={() => setSelected(project.id)}
          >
            {kind === 'video' ? <>
              <span className="video-legacy-card-title">{project.title}</span>
              <span className="video-legacy-card-meta">
                <span className="reels-badge">{project.platform}</span>
                <span className="reels-badge">{project.language}</span>
                <span className="reels-badge">{project.kind}</span>
              </span>
            </> : <>
              {project.title}<small>{project.platform} · {project.language} · {project.kind}</small>
            </>}
          </button>)}
      </div>
      {selected && <ProjectEditor key={selected} id={selected} onArchive={() => {
        setProjects(items => items?.filter(item => item.id !== selected));
        setSelected('');
      }}
        whisper={capabilities?.whisper ?? false}
        cloudTranscribe={capabilities?.cloudTranscribe ?? false}
        tts={capabilities?.tts ?? false}
      />}
    </div>
  </>;

  return <section className={`studio-projects${kind === 'video' ? ' studio-projects--video' : ''}`}>
    {kind !== 'video' && <h2>{kind === 'carousel' ? 'Carousel loyihalari' : 'Media loyihalari'}</h2>}
    {kind === 'video' && <>
      <div className="video-mode-bar">
        <div className="video-mode-switch" role="group" aria-label="Video montaj rejimi">
          <button type="button" className="studio-btn video-mode-pill" aria-pressed={videoMode === 'flow'} onClick={() => setVideoMode('flow')}>
            Google Flow (AI Reels)
          </button>
          <button type="button" className="studio-btn video-mode-pill" aria-pressed={videoMode === 'remix'} onClick={() => setVideoMode('remix')}>
            Real Video Remixer
          </button>
        </div>
      </div>
      <div hidden={videoMode !== 'flow'}>
        <ReelsStudio key={selected || sourceDraft || 'new-reel'} active={videoMode === 'flow'}
          seed={activeProject?.title ?? activeDraft?.topic ?? ''}
          brand={activeDraft?.brand ?? brands.find(brand => brand.id === brandId)?.name}
        />
      </div>
      <div hidden={videoMode !== 'remix'}><RealVideoRemixer /></div>
    </>}
    {kind === 'video' ? (
      <details className="video-legacy-drawer" open={selected || sourceDraft ? true : undefined}>
        <summary className="video-legacy-summary">
          <span>Eski video loyihalari</span>
          {filtered && <span className="reels-badge">{filtered.length}</span>}
        </summary>
        <div className="video-legacy-body">{legacyContent}</div>
      </details>
    ) : legacyContent}
  </section>;
}

function ProjectEditor({ id, onArchive, whisper, cloudTranscribe, tts }: {
  id: string;
  onArchive: () => void;
  whisper: boolean;
  cloudTranscribe: boolean;
  tts: boolean;
}) {
  const [project, setProject] = useState<ProjectDetail>();
  const [spec, setSpec] = useState<CarouselSpec | VideoSpec>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [publicationStatus, setPublicationStatus] = useState('');
  const [dirty, setDirty] = useState(false);
  const [storageOk, setStorageOk] = useState(true);
  const editKey = 'project:' + id;
  const [editingRevision, setEditingRevision] = useState(0);
  const [poll, setPoll] = useState(0);
  const [offset, setOffset] = useState(0);
  const lock = useRef(false);
  const navigate = useNavigate();
  const newConversation = useAtlasDraftStore(state => state.newConversation);
  const appendPrompt = useAtlasDraftStore(state => state.appendPrompt);

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    async function refresh(initial: boolean) {
      try {
        const next = await api.get(id);
        if (!active) return;
        setProject(next);
        if (initial && !poll) {
          const local = readLocalEdit<CarouselSpec | VideoSpec>(editKey);
          const restored = local?.value && typeof local.value === 'object' &&
            (next.kind === 'video' ? Array.isArray((local.value as VideoSpec).cuts) : Array.isArray((local.value as CarouselSpec).slides));
          setSpec(restored ? local.value : next.versions[0]?.spec);
          setEditingRevision(restored ? local.revision : next.revision);
          setDirty(Boolean(restored));
        }
        if (next.workflows.some(workflow => workflow.tasks.some(task =>
          ['QUEUED', 'WAITING_DEPENDENCY', 'RUNNING', 'DEFERRED'].includes(task.status)))) {
          timer = setTimeout(() => void refresh(false), 3000);
        }
      } catch (error) { if (active) setError(message(error)); }
    }
    void refresh(true);
    return () => { active = false; clearTimeout(timer); };
  }, [id, poll, editKey]);

  async function action(run: () => Promise<unknown>, refreshSpec = false, leave = false) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    try {
      await run();
      if (leave) return;
      const next = await api.get(id);
      setProject(next);
      setPoll(current => current + 1);
      if (refreshSpec) {
        setSpec(next.versions[0]?.spec);
        setEditingRevision(next.revision);
        setDirty(false);
        writeLocalEdit(editKey, next.revision);
      }
    } catch (error) { setError(message(error)); }
    finally { lock.current = false; setBusy(false); }
  }

  function changeSpec(next: CarouselSpec | VideoSpec) {
    setSpec(next);
    setDirty(true);
    setStorageOk(writeLocalEdit(editKey, editingRevision, next));
  }

  if (!project || !spec) return error ? <p role="alert">{error}</p> : <p role="status">Loyiha yuklanmoqda…</p>;
  const current = project.versions[0];
  return <div className="studio-project-editor">
    <div className="studio-actions">
      <h3>{project.title}</h3>
      <button onClick={() => { newConversation(); appendPrompt('show creative project ' + id); navigate('/'); }}>Atlas’da ochish</button>
      <button disabled={busy || dirty} onClick={() => void action(async () => {
        await api.archive(id, !project.archived);
        onArchive();
      }, false, true)}>{project.archived ? 'Unarchive' : 'Archive'}</button>
      {project.archived && <button disabled={busy} onClick={() => {
        if (!window.confirm('Delete this project, its saved revisions, and local exports?')) return;
        void action(async () => {
          const result = await api.remove(id);
          onArchive();
          if (!result.cleanupComplete) window.alert('Project removed. Some local files could not be cleaned up.');
        }, false, true);
      }}>Delete project</button>}
    </div>
    <div className="studio-actions">
      <small>{project.platform} · {project.language} · Versiya {current.number}</small>
      {dirty && <>
        <small role="status">{storageOk ? 'Tahrir shu brauzerda saqlandi' : 'Brauzerda saqlab bo‘lmadi'}</small>
        <button type="button" disabled={busy} onClick={() => {
          writeLocalEdit(editKey, current.number);
          setSpec(current.spec);
          setEditingRevision(current.number);
          setDirty(false);
        }}>Tahrirni bekor qilish</button>
      </>}
    </div>
    {dirty && editingRevision !== project.revision && <p role="alert">Loyihaning serverdagi versiyasi o‘zgargan. Mahalliy tahriringizni ko‘rib chiqing yoki joriy versiyani ochish uchun uni bekor qiling.</p>}
    {error && <p role="alert">{error}</p>}
    {publicationStatus && <p role="status">{publicationStatus}</p>}
    {project.source && <p>{project.source.originalName ?? 'Draft image'} · {project.source.duration.toFixed(1)} s
      {project.source.width > 0 && ` · ${project.source.width} × ${project.source.height} · ${project.source.audioTracks} audio tracks`}
      {project.source.rights && ` · ${project.source.rights}`}</p>}
    {project.source?.filename && <Media key={project.source.filename} id={id} path="source" filename="source.mp4" />}
    <fieldset disabled={busy || project.archived}>
      {project.kind === 'video' && <details>
        <summary>Video yoki audioni almashtirish</summary>
        <p>The replacement starts a new timeline. Earlier sources and transcripts remain in version history.</p>
        <form className="studio-fields" onSubmit={event => {
          event.preventDefault();
          const form = new FormData(event.currentTarget);
          form.set('revision', String(editingRevision));
          const file = form.get('video');
          const upload = file instanceof File && !!file.size;
          void action(() => api.replaceSource(id, upload ? form : Object.fromEntries(form), upload), true);
        }}>
          <label>Video or audio file<input name="video" type="file" accept=".mp4,.mov,.mp3,.m4a,.wav" /></label>
          <label>Or inbox filename<input name="filename" placeholder="podcast.mp3" /></label>
          <label>Rights or license<input name="rights" required maxLength={500} /></label>
          <label>Source URL<input name="reference" type="url" /></label>
          <label><input name="authorized" type="checkbox" value="true" required /> I have permission to edit and reuse this media</label>
          <button disabled={dirty || editingRevision !== project.revision}>Replace source</button>
        </form>
      </details>}
      <EditorControls
        key={id} project={project} spec={spec} dirty={dirty} revision={editingRevision}
        change={changeSpec}
        action={action}
        offset={offset} setOffset={setOffset} whisper={whisper}
        cloudTranscribe={cloudTranscribe} tts={tts}
      />
    </fieldset>

    <h4>Vazifalar va eksportlar</h4>
    {project.workflows.flatMap(workflow => workflow.tasks.map(task =>
      <article key={task.id} className="studio-task">
        <p><strong>{task.key}</strong> · {taskStatus(task.status)} · versiya {workflow.intelligence.revision}</p>
        {task.detail && <p>{taskMessage(task.detail)}</p>}
        {task.status === 'RUNNING' && /^Processed \d+%/.test(task.detail ?? '') &&
          <progress aria-label="Media eksporti" max={100} value={Number(task.detail?.match(/\d+/)?.[0])} />}
        {!project.archived && ['QUEUED', 'WAITING_DEPENDENCY', 'DEFERRED', 'PAUSED', 'RUNNING'].includes(task.status) &&
          (task.status !== 'RUNNING' || (task.key === 'render' || task.key === 'transcribe')) &&
          <button disabled={busy} onClick={() => void action(() => api.cancel(task.id))}>Cancel task</button>}
        {task.artifact?.files?.map(file => <Media key={file} id={id} filename={file} path={`renders/${task.id}/${file}`} />)}
        {!!task.artifact?.files?.length && task.artifact.files.length > 1 &&
          task.artifact.files.every(file => file.startsWith('slide-')) &&
          <Media id={id} filename="slides.tar" path={`renders/${task.id}/slides.tar`} downloadOnly />}
        {project.draftId && task.status === 'COMPLETED' &&
          (task.artifact?.files?.includes('video.mp4') || (task.artifact?.files?.length ?? 0) > 1 &&
            task.artifact?.files?.every(file => file.startsWith('slide-'))) &&
          <button disabled={busy || project.archived} onClick={() => void action(async () => {
            const draft = await contentApi.get(project.draftId!);
            await publishingApi.setMedia(draft.id, draft.revision, 'studio', project.id, task.id);
            setPublicationStatus('Export attached to the draft. Run publication preflight in Content Studio.');
          })}>Eksportni qoralamaga biriktirish</button>}
        {task.artifact?.spec && !project.archived &&
          <button disabled={busy || editingRevision !== project.revision || workflow.intelligence.revision !== current.number || dirty} onClick={() => {
            changeSpec(task.artifact!.spec!);
          }}>Slayd rejasini tahrirlash</button>}
        {task.artifact?.candidates?.map(candidate => <details key={`${candidate.start}:${candidate.end}`}>
          <summary>{candidate.topic} · {candidate.start}–{candidate.end} s</summary>
          <p>{candidate.reason}</p><p>Hook · {candidate.hook}</p><p>{candidate.editing}</p><p>{candidate.translation}</p>
          <blockquote>{candidate.excerpts.map(cue => cue.text).join(' ')}</blockquote>
          {'cuts' in spec && !project.archived && <button disabled={busy || editingRevision !== project.revision || workflow.intelligence.revision !== current.number} onClick={() => {
            changeSpec({ ...spec, cuts: [{ start: candidate.start, end: candidate.end }], textOverlay: Array.from(candidate.hook).slice(0, 42).join(''), notes: candidate.editing });

          }}>Klipni tanlash</button>}
          {'cuts' in spec && candidate.coldOpen && !project.archived &&
            <button disabled={busy || editingRevision !== project.revision || workflow.intelligence.revision !== current.number} onClick={() => {
              const opening = candidate.coldOpen!;
              changeSpec({ ...spec, cuts: [opening, { start: candidate.start, end: candidate.end }],
                textOverlay: Array.from(candidate.hook).slice(0, 42).join(''), notes: candidate.editing });

            }}>Klipni kirish parchasi bilan ishlatish</button>}
        </details>)}
        {task.artifact?.onScreen && 'cuts' in spec && !project.archived && <>
          {task.artifact.narration && <p>Narration script · {task.artifact.narration}</p>}
          <button disabled={busy || editingRevision !== project.revision || dirty || workflow.intelligence.revision !== current.number}
            onClick={() => {
              changeSpec({ ...spec, onScreen: task.artifact!.onScreen, notes: task.artifact!.notes ?? '' });

            }}>Kadr rejasini ko‘rish</button>
        </>}
        {task.artifact?.transcript && 'cuts' in spec && !project.archived && <button
          disabled={busy || editingRevision !== project.revision || dirty || workflow.intelligence.revision !== current.number}
          onClick={() => {
            changeSpec({ ...spec, transcript: task.artifact!.transcript!, translation: [] });

          }}>Transkriptni ko‘rib chiqish</button>}
        {task.artifact?.translation && 'cuts' in spec && !project.archived && <button
          disabled={busy || editingRevision !== project.revision || workflow.intelligence.revision !== current.number}
          onClick={() => {
            const translation = new Map(spec.translation.map(cue => [cue.start, cue]));
            for (const cue of task.artifact!.translation!) translation.set(cue.start, cue);
            changeSpec({ ...spec, translation: [...translation.values()].sort((a, b) => a.start - b.start) });

          }}>Tarjima subtitrlarini ko‘rish</button>}
      </article>))}
  </div>;
}

interface EditorProps {
  project: ProjectDetail; spec: CarouselSpec | VideoSpec; dirty: boolean; revision: number;
  change: (next: CarouselSpec | VideoSpec) => void;
  action: (run: () => Promise<unknown>, refreshSpec?: boolean) => Promise<void>;
  whisper: boolean; cloudTranscribe: boolean; tts: boolean;
  offset: number; setOffset: (offset: number) => void;
}

function EditorControls({ project, spec, dirty, revision, change, action, offset, setOffset, whisper, cloudTranscribe, tts }: EditorProps) {
  const [track, setTrack] = useState<'transcript' | 'translation' | 'onScreen'>('transcript');
  const [restore, setRestore] = useState('');
  const [voiceAuthorized, setVoiceAuthorized] = useState(false);
  const [narration, setNarration] = useState('');
  const [images, setImages] = useState<DraftImageAsset[]>();
  const [imageError, setImageError] = useState(false);
  useEffect(() => {
    if (!project.draftId) return;
    const controller = new AbortController();
    imageAssetApi.inspect(project.draftId, controller.signal)
      .then(data => { if (!controller.signal.aborted) setImages(data.assets.filter(asset => asset.status === 'READY')); })
      .catch(() => { if (!controller.signal.aborted) setImageError(true); });
    return () => controller.abort();
  }, [project.draftId]);
  const queue = (stage: Stage, slide: number | null = null) =>
    void action(() => api.queue(project.id, stage, slide, stage === 'highlights' || stage === 'translation' ? offset : 0));
  const changedElsewhere = revision !== project.revision;
  const validSaved = !dirty && !changedElsewhere;
  return <>
    {changedElsewhere && <p role="alert">Serverda yangi versiya saqlangan.</p>}
    <div className="studio-actions">
      <button disabled={!dirty || changedElsewhere} onClick={() => void action(() => api.edit(project.id, { revision, spec, voiceAuthorized }), true)}>Versiyani saqlash</button>
      {changedElsewhere && !dirty && <button onClick={() => void action(() => Promise.resolve(), true)}>Saqlangan versiyani ochish</button>}
      <button disabled={!validSaved} onClick={() => queue('render')}>Eksport qilish</button>
      <label>Versiya<select value={restore} onChange={event => setRestore(event.target.value)}>
        <option value="">Tanlang</option>
        {project.versions.map(version => <option key={version.number} value={version.number}>Revision {version.number}</option>)}
      </select></label>
      <button disabled={!restore || !validSaved} onClick={() => void action(() =>
        api.edit(project.id, { revision, restore: Number(restore) }), true)}>Tiklash</button>
    </div>
    {'slides' in spec ? <>
      <div className="studio-actions">
        <Option label="Uslub" value={spec.theme} values={['technology', 'minimal', 'creative']} change={theme => change({ ...spec, theme })} />
        <Option label="O‘lcham" value={spec.format} values={['portrait', 'square']} change={format => change({ ...spec, format })} />
        <button disabled={!validSaved} onClick={() => queue('carousel')}>Atlas orqali slaydlarni rejalash</button>
      </div>
      {spec.slides.map((slide, index) => {
        const update = (fields: Partial<typeof slide>) =>
          change({ ...spec, slides: spec.slides.map((item, position) => position === index ? { ...item, ...fields } : item) });
        const move = (other: number) => {
          const slides = [...spec.slides];
          [slides[index], slides[other]] = [slides[other], slides[index]];
          change({ ...spec, slides });
        };
        return <div className="studio-fields studio-edit-row" key={index}>
          <strong>Slayd {index + 1}</strong>
          <label>Sarlavha<input value={slide.title} maxLength={58} onChange={event => update({ title: event.target.value })} /></label>
          <label>Slayd matni<textarea value={slide.subtitle} maxLength={150} onChange={event => update({ subtitle: event.target.value })} /></label>
          <Option label="Joylashuv" value={slide.layout} values={['editorial', 'comparison', 'diagram', 'image', 'chart']} change={layout => update({ layout })} />
          {(slide.layout === 'comparison' || slide.layout === 'diagram') && <label>Labels (separate with commas)
            <input defaultValue={slide.labels?.join(', ') ?? ''} onBlur={event => update({
              labels: event.target.value.split(',').map(text => text.trim()).filter(Boolean),
            })} /></label>}
          {slide.layout === 'chart' && <>
            <label>Draft evidence<select value={slide.sourceUrl ?? ''} onChange={event => update({ sourceUrl: event.target.value || null })}>
              <option value="">Select source</option>
              {project.evidence.map(url => <option key={url}>{url}</option>)}
            </select></label>
            <label>Chart values (one label,value pair per line)<textarea
              defaultValue={slide.chart?.map(point => `${point.label},${point.value}`).join('\n') ?? ''}
              onBlur={event => update({ chart: event.target.value.split('\n').filter(Boolean).map(line => {
                const [label, value] = line.split(',');
                return { label, value: Number(value) };
              }) })} /></label>
          </>}
          {project.draftId && slide.layout === 'image' && <ImageChoice value={slide.imageId} assets={images} error={imageError} change={imageId => update({ imageId })} />}
          <div className="studio-actions">
            <button disabled={!index} onClick={() => move(index - 1)}>Yuqoriga</button>
            <button disabled={index === spec.slides.length - 1} onClick={() => move(index + 1)}>Pastga</button>
            <button disabled={spec.slides.length <= 2} onClick={() => change({ ...spec, slides: spec.slides.filter((_, position) => index !== position) })}>O‘chirish</button>
            <button disabled={!validSaved} onClick={() => queue('render', index)}>Slaydni eksport qilish</button>
            <button disabled={!validSaved} onClick={() => queue('carousel', index)}>Slaydni Atlas orqali yaxshilash</button>
          </div>
        </div>;
      })}
      <button disabled={spec.slides.length >= 6} onClick={() => change({
        ...spec, slides: [...spec.slides, { title: '', subtitle: '', layout: 'editorial', imageId: null }],
      })}>Slayd qo‘shish</button>
    </> : <>
      <div className="studio-fields">
        <Option label="Kadr" value={spec.format} values={['vertical', 'square', 'horizontal']} change={format => change({ ...spec, format })} />
        <Option label="Kadrni sig‘dirish" value={spec.fit} values={['crop', 'pad']} change={fit => change({ ...spec, fit })} />
        <Option label="Ovoz" value={spec.audio} values={['original', 'silent', 'voiceover']} change={audio => change({ ...spec, audio })} />
        {spec.audio === 'voiceover' && <>
          <div className="studio-ai-voice">
            <h4>Gemini AI Voice</h4>
            <p>Video uchun tabiiy ovoz yarating.</p>
            <textarea
              rows={5}
              maxLength={500}
              value={narration}
              placeholder="Ovoz chiqarib o‘qiladigan matn..."
              onChange={event => setNarration(event.target.value)}
            />
            <small>{narration.length} / 500</small>
            <button
              disabled={!tts || !narration.trim() || changedElsewhere || project.archived}
              onClick={() => {
                if (!window.confirm(
                  'Ushbu matn Gemini TTS orqali qayta ishlanishiga rozimisiz?'
                )) return;
                void action(async () => {
                  const result = await api.voiceover(project.id, revision, narration);
                  change({ ...spec, audio: 'voiceover', voiceover: result.filename });
                });
              }}
            >Gemini orqali ovoz yaratish</button>
            {!tts && <small>Google TTS hali sozlanmagan.</small>}
          </div>
          <label>MP3 in Studio inbox<input value={spec.voiceover} onChange={event => change({ ...spec, voiceover: event.target.value })} /></label>
          <label><input type="checkbox" checked={voiceAuthorized} onChange={event => setVoiceAuthorized(event.target.checked)} /> I have permission to use this voice</label>
        </>}
        <Option label="Transition" value={spec.transition ?? 'cut'} values={['cut', 'dip']} change={transition => change({ ...spec, transition })} />
        <label>Text overlay<input maxLength={42} value={spec.textOverlay ?? ''} onChange={event => change({ ...spec, textOverlay: event.target.value })} /></label>
        <Option label="Burn subtitles" value={spec.subtitles} values={['none', 'original', 'translated']} change={subtitles => change({ ...spec, subtitles })} />
        <Option label="Caption style" value={spec.captionStyle} values={['standard', 'emphasis']} change={captionStyle => change({ ...spec, captionStyle })} />
        <label>Belgi matni<input maxLength={32} value={spec.watermark} onChange={event => change({ ...spec, watermark: event.target.value })} /></label>
        <label>Montaj izohlari<textarea maxLength={1000} value={spec.notes} onChange={event => change({ ...spec, notes: event.target.value })} /></label>
      </div>
      <h4>Vaqt chizig‘i</h4>
      {!project.source?.filename && <button disabled={!validSaved} onClick={() => queue('storyboard')}>Plan short with Atlas</button>}
      {spec.cuts.map((cut, index) => <div className="studio-actions" key={index}>
        <span>Parcha {index + 1}</span>
        {(['start', 'end'] as const).map(key => <label key={key}>{key === 'start' ? 'Boshlanish' : 'Tugash'} (s)<input type="number" min={0} max={project.source?.duration} step={0.001}
          value={cut[key]} onChange={event => {
            const value = Number(event.target.value);
            change({ ...spec, cuts: spec.cuts.map((item, position) => position === index ? { ...item, [key]: value } : item) });
          }} /></label>)}
        {project.draftId && <ImageChoice value={cut.imageId} assets={images} error={imageError} change={imageId => {
          change({ ...spec, cuts: spec.cuts.map((item, position) => position === index ? { ...item, imageId } : item) });
        }} />}
        <button disabled={index === 0} onClick={() => {
          const cuts = [...spec.cuts];
          [cuts[index - 1], cuts[index]] = [cuts[index], cuts[index - 1]];
          change({ ...spec, cuts });
        }}>Oldinga surish</button>
        <button disabled={spec.cuts.length === 1} onClick={() => change({ ...spec, cuts: spec.cuts.filter((_, position) => position !== index) })}>O‘chirish</button>
      </div>)}
      <button disabled={spec.cuts.length >= 8} onClick={() => change({ ...spec, cuts: [...spec.cuts, { start: 0, end: Math.min(project.source?.duration ?? 1, 5) }] })}>Parcha qo‘shish</button>
      <h4>Transkript va subtitrlar</h4>
      {!!project.source?.audioTracks && <button disabled={!validSaved || !whisper} onClick={() => queue('transcribe')}>
        {whisper ? 'Transcribe source locally' : 'Local transcription unavailable. Import SRT or VTT.'}
      </button>}
      {!!project.source?.audioTracks && <button
        disabled={!validSaved || !cloudTranscribe || (project.source?.duration ?? 0) > 300}
        onClick={() => {
          if (!window.confirm(
            'Audio Google serveriga yuboriladi. Bunga ruxsatingiz bormi?'
          )) return;
          void action(() => api.queue(
            project.id,
            'transcribe',
            null,
            0,
            'google',
            true,
          ));
        }}
      >Gemini Transcribe</button>}
      <div className="studio-actions">
        <Option label="Track" value={track} values={['transcript', 'translation', 'onScreen']} change={value => setTrack(value === 'translation' || value === 'onScreen' ? value : 'transcript')} />
        <label>Import SRT or VTT<input type="file" accept=".srt,.vtt" disabled={!validSaved || track === 'onScreen'} onChange={event => {
          const file = event.target.files?.[0];
          if (file) void action(async () => {
            if (file.size > 512000) throw new Error('Subtitle file exceeds 512 KB');
            await api.edit(project.id, { revision, track, subtitleFile: await file.text() });
          }, true);
          event.target.value = '';
        }} /></label>
        {track !== 'onScreen' && (['srt', 'vtt'] as const).map(format => <Media key={format} id={project.id}
          path={`subtitles/${project.revision}/${format}?track=${track}&timeline=clip`} filename={`${track}.${format}`} downloadOnly />)}
        <label>Cue offset<input type="number" min={0} max={1799} value={offset} onChange={event => setOffset(Number(event.target.value))} /></label>
        <button disabled={!validSaved || !spec.transcript.length}
          onClick={() => void action(() => api.queue(project.id, 'highlights', null, -1))}>Find clip candidates</button>
        <button disabled={!validSaved || !spec.transcript[offset]} onClick={() => queue('highlights')}>Analyze cue window</button>
        <button disabled={!validSaved || !spec.transcript[offset]} onClick={() => queue('translation')}>Translate cues</button>
      </div>
      <CueEditor key={track} cues={spec[track] ?? []} change={cues => change({ ...spec, [track]: cues })} />
    </>}
  </>;
}

function ImageChoice({ value, assets, error, change }: {
  value?: string | null; assets?: DraftImageAsset[]; error: boolean; change: (value: string | null) => void;
}) {
  return <label>Qoralama rasmi
    <select value={value ?? ''} disabled={!assets} onChange={event => change(event.target.value || null)}>
      <option value="">{error ? 'Rasmlar yuklanmadi' : !assets ? 'Rasmlar yuklanmoqda…' : assets.length ? 'Rasm tanlang' : 'Qoralamada tayyor rasm yo‘q'}</option>
      {value && !assets?.some(asset => asset.id === value) && <option value={value}>Avval biriktirilgan rasm</option>}
      {assets?.map(asset => <option key={asset.id} value={asset.id}>
        {assetKinds[asset.kind]} · {new Date(asset.createdAt).toLocaleString('uz-UZ')}
      </option>)}
    </select>
  </label>;
}

const optionLabels: Record<string, string> = {
  technology: 'Texnologiya', minimal: 'Minimal', creative: 'Kreativ', portrait: 'Portret', square: 'Kvadrat',
  editorial: 'Tahririy', comparison: 'Taqqoslash', diagram: 'Diagramma', image: 'Rasm', chart: 'Grafik',
  vertical: 'Vertikal', horizontal: 'Gorizontal', crop: 'Qirqish', pad: 'Bo‘sh joy bilan sig‘dirish',
  original: 'Asl', silent: 'Ovozsiz', voiceover: 'Ovozlashtirish', none: 'O‘chiq', translated: 'Tarjima',
};
function Option({ label, value, values, change }: { label: string; value: string; values: string[]; change: (value: string) => void }) {
  return <label>{label}<select value={value} onChange={event => change(event.target.value)}>
    {values.map(option => <option key={option} value={option}>{optionLabels[option] ?? option}</option>)}
  </select></label>;
}

function CueEditor({ cues, change }: { cues: Cue[]; change: (cues: Cue[]) => void }) {
  const [page, setPage] = useState(0);
  const start = Math.min(page, Math.max(0, Math.ceil(cues.length / 20) - 1)) * 20;
  return <>
    {cues.slice(start, start + 20).map((cue, index) => {
      const position = index + start;
      const update = (fields: Partial<Cue>) => change(cues.map((item, row) => row === position ? { ...item, ...fields } : item));
      return <div className="studio-fields studio-edit-row" key={position}>
        <label>Start (s)<input type="number" min={0} step={0.001} value={cue.start} onChange={event => update({ start: Number(event.target.value) })} /></label>
        <label>End (s)<input type="number" min={0} step={0.001} value={cue.end} onChange={event => update({ end: Number(event.target.value) })} /></label>
        <label>Speaker<input value={cue.speaker ?? ''} onChange={event => update({ speaker: event.target.value })} /></label>
        <label>Cue text<textarea value={cue.text} onChange={event => update({ text: event.target.value })} /></label>
        <button onClick={() => change(cues.filter((_, row) => row !== position))}>Remove cue</button>
      </div>;
    })}
    <div className="studio-actions">
      <button disabled={!start} onClick={() => setPage(Math.max(0, start / 20 - 1))}>Previous cues</button>
      <span>{cues.length ? start + 1 : 0}–{Math.min(start + 20, cues.length)} of {cues.length}</span>
      <button disabled={start + 20 >= cues.length} onClick={() => setPage(start / 20 + 1)}>Next cues</button>
      <button onClick={() => {
        const start = cues.at(-1)?.end ?? 0;
        change([...cues, { start, end: start + 2, text: '' }]);
        setPage(Math.floor(cues.length / 20));
      }}>Add cue</button>
    </div>
  </>;
}

function Media({ id, path, filename, downloadOnly }: { id: string; path: string; filename: string; downloadOnly?: boolean }) {
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [pending, setPending] = useState(false);

  async function load() {
    setPending(true);
    setError('');
    try {
      const stream = !path.startsWith('subtitles/');
      if (stream) await api.mediaAccess(id);
      const result = stream ? api.mediaUrl(id, path) : URL.createObjectURL(await api.media(id, path));
      if (downloadOnly) {
        const link = document.createElement('a');
        link.href = result;
        link.download = filename;
        link.click();
        if (!stream) setTimeout(() => URL.revokeObjectURL(result), 5000);
      } else {
        setUrl(result);
      }
    } catch (error) { setError(message(error)); }
    finally { setPending(false); }
  }
  return <div className="studio-media-preview">
    {url ? <>
      {filename.endsWith('.mp4') ? <video src={url} controls preload="metadata" />
        : <img src={url} alt={filename} />}
      <a href={url} download={filename}>Download {filename}</a>
    </> : <button disabled={pending} onClick={() => void load()}>{pending ? 'Loading…' : `${downloadOnly ? 'Export' : 'Preview'} ${filename}`}</button>}
    {error && <p role="alert">{error}</p>}
  </div>;
}
