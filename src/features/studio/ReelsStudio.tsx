import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Check, Copy, Loader2, RefreshCw, RotateCcw, Sparkles } from 'lucide-react';
import { apiRequest } from '../../services/apiClient';
import { StudioFileInput } from './StudioFileInput';

const REEL_SECTIONS = [
  { id: 'reels-step-idea', label: '1. G‘oya' },
  { id: 'reels-step-prompts', label: '2. Prompt & Ovoz' },
  { id: 'reels-upload-step', label: '3. Montaj & Nashr' },
] as const;
function scrollToSection(id: (typeof REEL_SECTIONS)[number]['id']) {
  document.getElementById(id)?.scrollIntoView({
    block: 'start',
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  });
}

type ReelLanguage = 'uz' | 'en';
type AutoReelEditMode = 'informative_en' | 'pro_edit' | 'voiceover';

type HookStyle = 'cold_open' | 'question' | 'contrarian';
const MUSIC_STYLE_LABELS = {
  auto: 'Avto (Trend)',
  brazilian_phonk: 'Brazilian Phonk / Montagem',
  drift_phonk: 'Drift Phonk',
  dark_trap: 'Dark Tech-Trap',
  jersey_club: 'Jersey Club / Viral Bounce',
  cinematic_bass: 'Cinematic Bass Drop',
};
const TRANSITION_LABELS = {
  auto: 'Avto (AI)',
  whip: 'Horizontal Whip',
  zoom: 'Zoom Punch',
  glitch: 'Glitch / Slice',
  clock: 'Clock / Radial',
  flash: 'Dark Flash',
};
const VIDEO_EFFECT_LABELS = {
  auto: 'Avto (AI)',
  none: 'Effektsiz (Toza)',
  opening_blur: 'Blur → Focus',
  cinema: 'Cinema Vignette',
  rgb_glitch: 'RGB Glitch',
  colors_off: 'Colors Off → Rangli',
};
type VideoEffect = keyof typeof VIDEO_EFFECT_LABELS;
type MusicStyle = keyof typeof MUSIC_STYLE_LABELS;
type TransitionPreset = keyof typeof TRANSITION_LABELS;
type Clip = { voiceover?: string; index: number; timecode: string; title: string; flowPrompt: string; voiceoverUz: string; transitionTip: string };
const REEL_FORMAT_LABELS = {
  aura_grind: 'Aura',
  mind_blowing_fact: 'Fakt',
  practical_hack: 'Lifehack',
  mini_story: 'Hikoya',
  future_vision: 'Kelajak',
};
type ReelFormat = keyof typeof REEL_FORMAT_LABELS;
type Idea = {
  format?: ReelFormat;
  day?: string;
  title?: string;
  angle?: string;
  dailyConcept: string;
  coldOpenHook: string;
  whyTrending?: string;
  recommendedDurationSec?: number;
  recommendedClipCount?: number;
  recommendedHookStyle?: HookStyle;
};
type EditPlan = {
  transitionPreset: 'energetic' | 'cinematic' | 'punchy';
  pace: 'fast' | 'balanced' | 'dramatic';
  musicMood: string;
  videoEffect?: Exclude<VideoEffect, 'auto'>;
};
type Pack = {
  language?: ReelLanguage;
  format?: ReelFormat;
  fullVoiceover?: string;
  dailyConcept: string;
  coldOpenHook: string;
  visualAnchor: string;
  clips: Clip[];
  editPlan?: EditPlan;
  instagramCaption?: string;
  hashtags?: string[];
  calloutBadges?: string[];
  musicPrompt: string;
  musicStyle?: Exclude<MusicStyle, 'auto'>;
  fullVoiceoverUz: string;
  characterCount: number;
  durationSec: number;
  aspectRatio: '9:16' | '16:9';
};

function formatPackCaption(pack?: Pack): string {
  if (!pack) return '';
  const body = pack.instagramCaption?.trim() ?? '';
  const tags = Array.isArray(pack.hashtags)
    ? pack.hashtags.map(tag => tag.trim()).filter(Boolean).join(' ')
    : '';
  return [body, tags].filter(Boolean).join('\n\n');
}
type Artifact = { filename: string };
type MusicTrack = Artifact & { title: string };
type HostClipStylize = 'none' | 'dark_noir' | 'cyber_dark';
type HostClipRole = 'hook' | 'outro' | 'both';
type HostClipItem = { id: string; filename: string; title: string; role?: HostClipRole; createdAt: string };
type VoiceOption = {
  voiceId: string;
  name: string;
  language: string;
  labels: Record<string, string>;
  isUzbek: boolean;
  previewUrl?: string;
  preview_url?: string;
};
type PublishResult = {
  status: 'PUBLISHED' | 'UNCERTAIN' | 'FAILED';
  permalink?: string;
  externalId?: string;
  reason?: string;
  filename: string;
};
type ActionKind = 'pack' | 'voice' | 'music' | 'library' | 'reel' | 'pixabay' | 'publish' | 'publish_tg';
type AssembledReel = Artifact & { durationSec: number; coverReady?: boolean; previewUrl?: string };
type AutoPixabayResponse = AssembledReel & {
  pack: Pack;
  language: ReelLanguage;
  caption: string;
  clipIds: string[];
  usedVoiceover: boolean;
};
type SavedSession = {
  language?: ReelLanguage;
  topic?: string;
  durationSec?: number;
  aspectRatio?: '9:16' | '16:9';
  hookStyle?: HookStyle;
  moreDurations?: boolean;
  pack?: Pack;
  voiceoverText?: string;
  voiceFilename?: string;
  musicFilename?: string;
  libraryTrackName?: string;
  musicStyle?: MusicStyle;
  transitionPreset?: TransitionPreset;
  assembledReel?: AssembledReel;
  selectedVoiceId?: string;
  caption?: string;
};

const SESSION_STORAGE_KEY = 'ai-os-reels-studio-v1';
const VOICE_STORAGE_KEY = 'aios.reels.voiceId';
const PRIMARY_DURATIONS = [16, 24] as const;
const EXTRA_DURATIONS = [8, 32, 40, 48, 56, 64] as const;
const VALID_DURATIONS = new Set<number>([...PRIMARY_DURATIONS, ...EXTRA_DURATIONS]);
const MP3_FILE_RE = /^[a-f0-9-]{36}\.mp3$/;
const MP4_FILE_RE = /^[a-f0-9-]{36}\.mp4$/;

function voiceStorageKey(language: ReelLanguage) {
  return language === 'uz' ? VOICE_STORAGE_KEY : `${VOICE_STORAGE_KEY}.en`;
}

function readSavedVoiceId(language: ReelLanguage): string {
  try { return localStorage.getItem(voiceStorageKey(language)) ?? ''; }
  catch { return ''; }
}

function saveVoiceId(voiceId: string, language: ReelLanguage) {
  try {
    if (voiceId) localStorage.setItem(voiceStorageKey(language), voiceId);
    else localStorage.removeItem(voiceStorageKey(language));
  } catch { /* ignore storage restrictions */ }
}

function readSavedSession(): SavedSession {
  try {
    const raw = localStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const session: SavedSession = {};
    session.language = parsed.language === 'en' ? 'en' : 'uz';
    if (typeof parsed.topic === 'string' && parsed.topic.length > 0) session.topic = parsed.topic.slice(0, 600);
    if (typeof parsed.durationSec === 'number' && VALID_DURATIONS.has(parsed.durationSec)) {
      session.durationSec = parsed.durationSec;
    }
    if (parsed.aspectRatio === '9:16' || parsed.aspectRatio === '16:9') {
      session.aspectRatio = parsed.aspectRatio;
    }
    if (parsed.hookStyle === 'cold_open' || parsed.hookStyle === 'question' || parsed.hookStyle === 'contrarian') {
      session.hookStyle = parsed.hookStyle;
    }
    if (typeof parsed.moreDurations === 'boolean') session.moreDurations = parsed.moreDurations;
    if (
      parsed.pack &&
      typeof parsed.pack === 'object' &&
      !Array.isArray(parsed.pack) &&
      Array.isArray((parsed.pack as Pack).clips) &&
      typeof (parsed.pack as Pack).visualAnchor === 'string'
    ) {
      session.pack = parsed.pack as Pack;
    }
    if (typeof parsed.voiceoverText === 'string') session.voiceoverText = parsed.voiceoverText;
    const voiceName = typeof parsed.voiceFilename === 'string' ? parsed.voiceFilename : parsed.voiceFile;
    if (typeof voiceName === 'string' && MP3_FILE_RE.test(voiceName)) session.voiceFilename = voiceName;
    const musicName = typeof parsed.musicFilename === 'string' ? parsed.musicFilename : parsed.musicFile;
    if (typeof musicName === 'string' && MP3_FILE_RE.test(musicName)) session.musicFilename = musicName;
    if (typeof parsed.libraryTrackName === 'string') session.libraryTrackName = parsed.libraryTrackName;
    if (typeof parsed.musicStyle === 'string' && Object.hasOwn(MUSIC_STYLE_LABELS, parsed.musicStyle))
      session.musicStyle = parsed.musicStyle as MusicStyle;
    if (typeof parsed.transitionPreset === 'string' && Object.hasOwn(TRANSITION_LABELS, parsed.transitionPreset))
      session.transitionPreset = parsed.transitionPreset as TransitionPreset;
    if (parsed.assembledReel && typeof parsed.assembledReel === 'object' && !Array.isArray(parsed.assembledReel)) {
      const candidate = parsed.assembledReel as Record<string, unknown>;
      if (
        typeof candidate.filename === 'string' &&
        MP4_FILE_RE.test(candidate.filename) &&
        typeof candidate.durationSec === 'number' &&
        Number.isFinite(candidate.durationSec) &&
        candidate.durationSec > 0
      ) {
        session.assembledReel = {
          filename: candidate.filename,
          durationSec: candidate.durationSec,
          coverReady: candidate.coverReady === true,
          previewUrl: `/api/video/reels/${candidate.filename}?inline=1`,
        };
      }
    }
    if (typeof parsed.selectedVoiceId === 'string' && parsed.selectedVoiceId.trim()) {
      session.selectedVoiceId = parsed.selectedVoiceId.trim();
    }
    if (typeof parsed.caption === 'string') session.caption = parsed.caption.slice(0, 2200);
    return session;
  } catch {
    return {};
  }
}

function writeSavedSession(session: SavedSession) {
  try {
    localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch { /* ignore storage quota or privacy-mode errors */ }
}

function clearSavedSession() {
  try {
    localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch { /* ignore storage restrictions */ }
}

const hookStyleLabels: Record<HookStyle, string> = {
  cold_open: 'Cold Open',
  question: 'Savol',
  contrarian: 'Kutilmagan fikr',
};

export function ReelsStudio({ seed, brand, active = true }: { seed: string; brand?: string; active?: boolean }) {
  const [initialSession] = useState<SavedSession>(() => readSavedSession());
  const [studioMode, setStudioMode] = useState<'auto' | 'pro'>('auto');
  const [language, setLanguage] = useState<ReelLanguage>(initialSession.language ?? 'uz');
  const [editMode, setEditMode] = useState<AutoReelEditMode>('informative_en');
  const [editedTopic, setEditedTopic] = useState<string | undefined>(() =>
    seed.trim() ? seed.trim() : initialSession.topic,
  );
  const topic = editedTopic ?? seed;

  useEffect(() => {
    if (seed.trim()) setEditedTopic(seed.trim());
  }, [seed]);
  const [durationSec, setDuration] = useState(() => initialSession.durationSec ?? 24);
  const [showMoreDurations, setShowMoreDurations] = useState(() => initialSession.moreDurations ?? false);
  const [aspectRatio, setAspectRatio] = useState<'9:16' | '16:9'>(() => initialSession.aspectRatio ?? '9:16');
  const [hookStyle, setHookStyle] = useState<HookStyle>(() => initialSession.hookStyle ?? 'cold_open');
  const [musicStyle, setMusicStyle] = useState<MusicStyle>(initialSession.musicStyle ?? 'auto');
  const [videoEffect, setVideoEffect] = useState<VideoEffect>('auto');
  const [transitionPreset, setTransitionPreset] = useState<TransitionPreset>(initialSession.transitionPreset ?? 'auto');
  const [idea, setIdea] = useState<Idea>();
  const [ideaError, setIdeaError] = useState('');
  const [ideaRefreshing, setIdeaRefreshing] = useState(false);
  const [available, setAvailable] = useState<boolean>();
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [voicesStatus, setVoicesStatus] = useState<'idle' | 'ready' | 'error'>('idle');
  const [selectedVoiceId, setSelectedVoiceId] = useState(() => initialSession.selectedVoiceId ?? readSavedVoiceId(initialSession.language ?? 'uz'));
  const [enVoices, setEnVoices] = useState<VoiceOption[]>([]);
  const [autoVoiceId, setAutoVoiceId] = useState(() => readSavedVoiceId('en'));
  const [previewingVoiceId, setPreviewingVoiceId] = useState('');
  const [voicePreviewError, setVoicePreviewError] = useState('');
  const voicePreviewAudioRef = useRef<HTMLAudioElement | null>(null);
  const [pack, setPack] = useState<Pack | undefined>(() => initialSession.pack);
  const [voice, setVoice] = useState<Artifact | undefined>(() =>
    initialSession.voiceFilename ? { filename: initialSession.voiceFilename } : undefined,
  );
  const [generatedMusic, setGeneratedMusic] = useState<Artifact | undefined>(() =>
    initialSession.musicFilename ? { filename: initialSession.musicFilename } : undefined,
  );
  const [musicResetKey, setMusicResetKey] = useState(0);
  const [library, setLibrary] = useState<MusicTrack[]>();
  const [libraryError, setLibraryError] = useState('');
  const [libraryTrackName, setLibraryTrackName] = useState(initialSession.libraryTrackName);
  const libraryTrack = library?.find(track => track.filename === libraryTrackName);
  const [hostClips, setHostClips] = useState<HostClipItem[]>([]);
  const [hostStylize, setHostStylize] = useState<HostClipStylize>('dark_noir');
  const [hostBusy, setHostBusy] = useState(false);
  const [hostError, setHostError] = useState('');
  const [voiceUploadResetKey, setVoiceUploadResetKey] = useState(0);
  const [hasCustomVoice, setHasCustomVoice] = useState(false);
  const [clipsResetKey, setClipsResetKey] = useState(0);
  const [reel, setReel] = useState<AssembledReel | undefined>(() => initialSession.assembledReel);
  const [publishCaption, setPublishCaption] = useState(() => initialSession.caption ?? '');
  const [promptsReviewed, setPromptsReviewed] = useState(Boolean(initialSession.assembledReel));
  const [coverVersion, setCoverVersion] = useState(0);
  const [publishResult, setPublishResult] = useState<PublishResult>();
  const [igPolling, setIgPolling] = useState(false);
  const [telegramPublishResult, setTelegramPublishResult] = useState<PublishResult>();
  const [autoCaptions, setAutoCaptions] = useState(true);
  const [voiceText, setVoiceText] = useState<string | undefined>(() => initialSession.voiceoverText);
  const [restoredWithPack, setRestoredWithPack] = useState(() => Boolean(initialSession.pack));
  const script = voiceText ?? pack?.fullVoiceover ?? pack?.fullVoiceoverUz ?? '';
  const [busy, setBusy] = useState<ActionKind>();
  const [error, setError] = useState('');
  const [errorScope, setErrorScope] = useState<ActionKind>();
  const [copied, setCopied] = useState('');
  const lock = useRef(false);
  const ideaAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    const openMontage = () => scrollToSection('reels-upload-step');
    window.addEventListener('reels:open-montage', openMontage);
    return () => window.removeEventListener('reels:open-montage', openMontage);
  }, []);

  useEffect(() => {
    if (copied !== 'voice-script') return;
    const timeout = window.setTimeout(() => setCopied(''), 1500);
    return () => window.clearTimeout(timeout);
  }, [copied]);

  useEffect(() => {
    const controller = new AbortController();
    void apiRequest<MusicTrack[]>('/api/video/music/library', 'GET', 15_000, undefined, 'json', controller.signal)
      .then(tracks => setLibrary(current => [
        ...tracks,
        ...(current ?? []).filter(track => !tracks.some(saved => saved.filename === track.filename)),
      ]))
      .catch(failure => {
        if (!controller.signal.aborted) setLibraryError(failure instanceof Error ? failure.message : 'Musiqalarni yuklab bo‘lmadi.');
      });
    void apiRequest<{ clips: HostClipItem[]; stylize: HostClipStylize }>('/api/video/host-clips', 'GET', 15_000, undefined, 'json', controller.signal)
      .then(data => {
        if (controller.signal.aborted || !data) return;
        setHostClips(Array.isArray(data.clips) ? data.clips : []);
        if (data.stylize) setHostStylize(data.stylize);
      })
      .catch(() => undefined);
    void Promise.all([
      apiRequest<VoiceOption[]>('/api/video/voiceover/voices?language=en', 'GET', 15_000, undefined, 'json', controller.signal).catch(() => []),
      apiRequest<{ settings?: { autoReelVoiceId?: string } } | null>('/api/video/reels/daily-status', 'GET', 10_000, undefined, 'json', controller.signal).catch(() => null),
    ]).then(([list, daily]) => {
      if (controller.signal.aborted || !Array.isArray(list) || !list.length) return;
      setEnVoices(list);
      const fromDaily = daily?.settings?.autoReelVoiceId?.trim() ?? '';
      const fromLocal = readSavedVoiceId('en');
      const creatorDefault =
        list.find(v => /\b(charlie|liam|chris|josh)\b/i.test(v.name))?.voiceId ??
        list[0]?.voiceId ??
        '';
      const chosen =
        (fromDaily && list.some(v => v.voiceId === fromDaily) ? fromDaily : '') ||
        (fromLocal && list.some(v => v.voiceId === fromLocal) ? fromLocal : '') ||
        creatorDefault;
      if (chosen) setAutoVoiceId(chosen);
    });
    return () => {
      controller.abort();
      if (voicePreviewAudioRef.current) {
        voicePreviewAudioRef.current.pause();
        voicePreviewAudioRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    writeSavedSession({
      language,
      topic: editedTopic,
      durationSec,
      aspectRatio,
      hookStyle,
      musicStyle,
      transitionPreset,
      moreDurations: showMoreDurations,
      pack,
      voiceoverText: voiceText,
      voiceFilename: voice?.filename,
      musicFilename: generatedMusic?.filename,
      libraryTrackName,
      assembledReel: reel
        ? { filename: reel.filename, durationSec: reel.durationSec, coverReady: reel.coverReady, previewUrl: `/api/video/reels/${reel.filename}?inline=1` }
        : undefined,
      selectedVoiceId: selectedVoiceId || undefined,
      caption: publishCaption || undefined,
    });
  }, [
    language,
    editedTopic,
    durationSec,
    aspectRatio,
    hookStyle,
    musicStyle,
    transitionPreset,
    showMoreDurations,
    pack,
    voiceText,
    voice,
    generatedMusic,
    libraryTrackName,
    reel,
    selectedVoiceId,
    publishCaption,
  ]);

  useEffect(() => {
    const checks: Array<{ filename: string; clear: () => void }> = [];
    if (initialSession.voiceFilename) {
      checks.push({ filename: initialSession.voiceFilename, clear: () => setVoice(undefined) });
    }
    if (initialSession.musicFilename) {
      checks.push({ filename: initialSession.musicFilename, clear: () => setGeneratedMusic(undefined) });
    }
    if (initialSession.assembledReel?.filename) {
      checks.push({ filename: initialSession.assembledReel.filename, clear: () => setReel(undefined) });
    }
    if (!checks.length) return;
    const controller = new AbortController();
    for (const item of checks) {
      void fetch(`/api/video/reels/${item.filename}?inline=1`, {
        method: 'HEAD',
        cache: 'no-store',
        signal: controller.signal,
      })
        .then(response => {
          if (!controller.signal.aborted && response.status === 404) {
            item.clear();
          }
        })
        .catch(() => undefined);
    }
    return () => controller.abort();
  }, [initialSession]);

  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    void apiRequest<Idea>(`/api/video/daily-reel-idea?language=${language}&editMode=${editMode}`, 'GET', 120_000, undefined, 'json', controller.signal)
      .then(next => {
        if (controller.signal.aborted) return;
        setIdea(next);
        setIdeaError('');
      })
      .catch((failure: unknown) => {
        if (!controller.signal.aborted) {
          setIdeaError(failure instanceof Error ? failure.message : 'Kunlik g‘oya vaqtincha mavjud emas.');
        }
      });
    void apiRequest<{ available: boolean; defaultVoiceId?: string | null }>(`/api/video/voiceover/status?language=${language}`, 'GET', 10_000, undefined, 'json', controller.signal)
      .then(status => {
        if (controller.signal.aborted) return;
        setAvailable(status.available);
        if (!status.available) return;
        return apiRequest<VoiceOption[]>(`/api/video/voiceover/voices?language=${language}`, 'GET', 15_000, undefined, 'json', controller.signal)
          .then(list => {
            if (controller.signal.aborted || !Array.isArray(list)) return;
            const saved = readSavedVoiceId(language) || ((initialSession.language ?? 'uz') === language ? initialSession.selectedVoiceId : '');
            const fallbackDefault = status.defaultVoiceId ?? '';
            const chosen =
              (saved && list.some(item => item.voiceId === saved) ? saved : '') ||
              (fallbackDefault && list.some(item => item.voiceId === fallbackDefault) ? fallbackDefault : '') ||
              list[0]?.voiceId ||
              '';
            setVoices(list);
            setSelectedVoiceId(chosen);
            setVoicesStatus('ready');
          })
          .catch(() => { if (!controller.signal.aborted) setVoicesStatus('error'); });
      })
      .catch(() => { if (!controller.signal.aborted) setAvailable(false); });
    return () => {
      controller.abort();
      ideaAbortRef.current?.abort();
    };
  }, [active, language, editMode, initialSession.language, initialSession.selectedVoiceId]);

  async function refreshIdea(force: boolean) {
    ideaAbortRef.current?.abort();
    const controller = new AbortController();
    ideaAbortRef.current = controller;
    setIdeaRefreshing(true);
    setIdeaError('');
    try {
      const next = await apiRequest<Idea>(
        `/api/video/daily-reel-idea?language=${language}&editMode=${editMode}${force ? '&refresh=1' : ''}`,
        'GET',
        120_000,
        undefined,
        'json',
        controller.signal,
      );
      if (!controller.signal.aborted) setIdea(next);
    } catch (failure) {
      if (!controller.signal.aborted) {
        setIdeaError(failure instanceof Error ? failure.message : 'Kunlik g‘oyani yangilab bo‘lmadi.');
      }
    } finally {
      if (!controller.signal.aborted) setIdeaRefreshing(false);
    }
  }

  async function run(action: ActionKind, execute: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(action);
    setError('');
    setErrorScope(undefined);
    try { await execute(); }
    catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Amal bajarilmadi.');
      setErrorScope(action);
    }
    finally { lock.current = false; setBusy(undefined); }
  }

  function create(
    nextTopic: string,
    hook?: string,
    overrides?: { durationSec?: number; hookStyle?: HookStyle; format?: ReelFormat; language?: ReelLanguage },
  ) {
    const trimmed = nextTopic.trim();
    if (!trimmed) return;
    const targetDuration = overrides?.durationSec ?? durationSec;
    const targetHookStyle = overrides?.hookStyle ?? hookStyle;
    void run('pack', async () => {
      const next = await apiRequest<Pack>('/api/video/flow-prompts', 'POST', 150_000, {
        topic: trimmed,
        language: overrides?.language ?? language,
        durationSec: targetDuration,
        aspectRatio,
        brand,
        hookStyle: targetHookStyle,
        format: overrides?.format,
        musicStyle,
        hook,
      });
      setPack(next);
      setPromptsReviewed(false);
      scrollToSection('reels-step-prompts');
      setVoiceText(undefined);
      setVoice(undefined);
      setGeneratedMusic(undefined);
      setReel(undefined);
      setPublishResult(undefined);
      setPublishCaption(formatPackCaption(next).slice(0, 2200));
      setRestoredWithPack(false);
      setCopied('');
    });
  }

  function switchLanguage(next: ReelLanguage) {
    if (language === next || lock.current) return;
    const previousPack = pack;
    const currentTopic = topic.trim() || previousPack?.dailyConcept;
    setLanguage(next);
    setIdea(undefined);
    setIdeaError('');
    setIdeaRefreshing(false);
    setVoices([]);
    setVoicesStatus('idle');
    setSelectedVoiceId('');
    setAvailable(undefined);
    setPack(undefined);
    setVoice(undefined);
    setVoiceText(undefined);
    setVoiceUploadResetKey(current => current + 1);
    setHasCustomVoice(false);
    setClipsResetKey(current => current + 1);
    setGeneratedMusic(undefined);
    setReel(undefined);
    setPublishCaption('');
    setPublishResult(undefined);
    setPromptsReviewed(false);
    setRestoredWithPack(false);
    setCopied('');
    setError('');
    setErrorScope(undefined);
    if (previousPack && currentTopic) {
      create(currentTopic, undefined, { language: next, durationSec: previousPack.durationSec, format: previousPack.format });
    }
  }

  function resetSession() {
    clearSavedSession();
    scrollToSection('reels-step-idea');
    setPromptsReviewed(false);
    setEditedTopic(undefined);
    setDuration(24);
    setShowMoreDurations(false);
    setAspectRatio('9:16');
    setHookStyle('cold_open');
    setMusicStyle('auto');
    setTransitionPreset('auto');
    setVideoEffect('auto');
    setLibraryTrackName(undefined);
    setPack(undefined);
    setVoiceText(undefined);
    setVoice(undefined);
    setGeneratedMusic(undefined);
    setMusicResetKey(current => current + 1);
    setVoiceUploadResetKey(current => current + 1);
    setHasCustomVoice(false);
    setClipsResetKey(current => current + 1);
    setReel(undefined);
    setPublishCaption('');
    setPublishResult(undefined);
    setRestoredWithPack(false);
    setCopied('');
    setError('');
    setErrorScope(undefined);
  }

  async function uploadHostClipFile(file: File | undefined, role: HostClipRole) {
    if (!file || hostBusy) return;
    setHostBusy(true);
    setHostError('');
    try {
      const form = new FormData();
      form.set('clip', file);
      form.set('stylize', hostStylize);
      form.set('role', role);
      const res = await apiRequest<{ clip: HostClipItem; stylize: HostClipStylize }>(
        '/api/video/host-clips',
        'POST',
        60_000,
        form,
      );
      setHostClips(prev => [
        res.clip,
        ...prev.filter(c => c.id !== res.clip.id && (role === 'both' || c.role !== role)),
      ]);
      setHostStylize(res.stylize);
    } catch (failure) {
      setHostError(failure instanceof Error ? failure.message : 'Boshlovchi videosi yuklanmadi.');
    } finally {
      setHostBusy(false);
    }
  }

  async function removeHostClip(id: string) {
    if (hostBusy) return;
    setHostBusy(true);
    setHostError('');
    try {
      await apiRequest(`/api/video/host-clips/${encodeURIComponent(id)}`, 'DELETE', 15_000);
      setHostClips(prev => prev.filter(c => c.id !== id));
    } catch (failure) {
      setHostError(failure instanceof Error ? failure.message : 'O‘chirib bo‘lmadi.');
    } finally {
      setHostBusy(false);
    }
  }

  async function changeHostStylize(next: HostClipStylize) {
    if (hostBusy || next === hostStylize) return;
    setHostBusy(true);
    setHostError('');
    try {
      const res = await apiRequest<{ stylize: HostClipStylize }>(
        '/api/video/host-clips/stylize',
        'PATCH',
        10_000,
        { stylize: next },
      );
      setHostStylize(res.stylize);
    } catch (failure) {
      setHostError(failure instanceof Error ? failure.message : 'Filtr saqlanmadi.');
    } finally {
      setHostBusy(false);
    }
  }

  function stopVoicePreview() {
    if (voicePreviewAudioRef.current) {
      voicePreviewAudioRef.current.pause();
      voicePreviewAudioRef.current = null;
    }
    setPreviewingVoiceId('');
  }

  function selectAutoVoice(nextId: string) {
    stopVoicePreview();
    setVoicePreviewError('');
    setAutoVoiceId(nextId);
    saveVoiceId(nextId, 'en');
    if (language === 'en') setSelectedVoiceId(nextId);
    void apiRequest('/api/video/reels/daily-settings', 'PATCH', 10_000, {
      autoReelVoiceId: nextId,
    }).catch(() => undefined);
  }

  function toggleVoicePreview(option?: VoiceOption) {
    if (!option?.voiceId) return;
    setVoicePreviewError('');
    if (previewingVoiceId === option.voiceId) {
      stopVoicePreview();
      return;
    }
    stopVoicePreview();
    const audio = new Audio(`/api/video/voices/${encodeURIComponent(option.voiceId)}/preview`);
    voicePreviewAudioRef.current = audio;
    setPreviewingVoiceId(option.voiceId);
    audio.addEventListener('ended', () => {
      if (voicePreviewAudioRef.current === audio) {
        voicePreviewAudioRef.current = null;
        setPreviewingVoiceId('');
      }
    });
    audio.addEventListener('error', () => {
      if (voicePreviewAudioRef.current === audio) {
        voicePreviewAudioRef.current = null;
        setPreviewingVoiceId('');
        setVoicePreviewError('Ovoz namunasini tinglab bo‘lmadi.');
      }
    });
    void audio.play().catch(() => {
      if (voicePreviewAudioRef.current === audio) {
        voicePreviewAudioRef.current = null;
        setPreviewingVoiceId('');
        setVoicePreviewError('Ovoz namunasini ijro etib bo‘lmadi.');
      }
    });
  }

  function generateAutoPixabay(preferredTopic?: string) {
    void run('pixabay', async () => {
      const targetTopic = (preferredTopic ?? idea?.angle ?? idea?.dailyConcept ?? topic).trim() || undefined;
      setPack(undefined);
      setVoiceText(undefined);
      setVoice(undefined);
      setGeneratedMusic(undefined);
      const result = await apiRequest<AutoPixabayResponse>('/api/video/reels/auto-pixabay', 'POST', 360_000, {
        topic: targetTopic,
        language,
        editMode,
        voiceId: autoVoiceId || undefined,
        transitionPreset,
        videoEffect,
      });
      setPack(result.pack);
      setPromptsReviewed(true);
      setVoiceText(result.pack.fullVoiceover ?? result.pack.fullVoiceoverUz);
      setReel({
        filename: result.filename,
        durationSec: result.durationSec,
        coverReady: result.coverReady,
        previewUrl: `/api/video/reels/${result.filename}?inline=1`,
      });
      setCoverVersion(version => version + 1);
      setPublishCaption((result.caption || formatPackCaption(result.pack)).slice(0, 2200));
      setPublishResult(undefined);
      setTelegramPublishResult(undefined);
      setRestoredWithPack(false);
      if (studioMode === 'pro') scrollToSection('reels-upload-step');
    });
  }

  function publishCurrentReelToTelegram() {
    if (!reel) return;
    const caption = (publishCaption.trim() || idea?.title || pack?.dailyConcept || 'Smart Tech Tips').slice(0, 1020);
    void run('publish_tg', async () => {
      const result = await apiRequest<PublishResult>('/api/video/publish-telegram', 'POST', 180_000, {
        filename: reel.filename,
        caption,
      });
      setTelegramPublishResult(result);
    });
  }

  function generateFromIdea(current: Idea) {
    const nextTopic = current.angle ?? current.dailyConcept;
    const rawDuration = current.recommendedDurationSec;
    const nextDuration = rawDuration && VALID_DURATIONS.has(rawDuration) ? rawDuration : durationSec;
    const nextHookStyle = current.recommendedHookStyle ?? hookStyle;
    setEditedTopic(nextTopic);
    setDuration(nextDuration);
    if ((EXTRA_DURATIONS as readonly number[]).includes(nextDuration)) {
      setShowMoreDurations(true);
    }
    setHookStyle(nextHookStyle);
    create(nextTopic, current.coldOpenHook, { durationSec: nextDuration, hookStyle: nextHookStyle, format: current.format });
  }

  async function copy(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(key);
      setError('');
      setErrorScope(undefined);
    } catch {
      setError('Nusxalab bo‘lmadi. Matnni belgilab, qo‘lda nusxalang.');
      setErrorScope(key === 'caption' ? 'publish' : 'pack');
    }
  }

  function submitAssembly(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const clips = form.getAll('clips').filter((clip): clip is File => clip instanceof File && Boolean(clip.size));
    if (!clips.length || clips.length > 8 || (pack && clips.length !== pack.clips.length)) {
      setError(pack ? `Paketga mos ${pack.clips.length} ta klip tanlang.` : '1–8 ta MP4 klip tanlang.');
      setErrorScope('reel');
      return;
    }
    const uploadedVoice = form.get('voice');
    if (uploadedVoice instanceof File && !uploadedVoice.size) form.delete('voice');
    const hasUploadedVoice = form.has('voice');
    if (!hasUploadedVoice && voice) {
      form.set('voiceName', voice.filename);
    }
    if (hasUploadedVoice || voice) {
      form.set('autoCaptions', String(autoCaptions));
      if (autoCaptions && script.trim()) form.set('captionText', script.trim());
    }
    form.set('language', language);
    if (pack?.coldOpenHook?.trim()) form.set('hookTitle', pack.coldOpenHook.trim());
    if (pack?.editPlan) form.set('editPlan', JSON.stringify(pack.editPlan));
    if (pack?.calloutBadges?.length) form.set('calloutBadges', JSON.stringify(pack.calloutBadges));
    form.delete('library-upload');
    if (libraryTrack) form.set('musicLibraryName', libraryTrack.filename);
    else if (generatedMusic) form.set('musicName', generatedMusic.filename);
    void run('reel', async () => {
      const assembled = await apiRequest<AssembledReel>('/api/video/reels/assemble', 'POST', 300_000, form);
      setReel({ ...assembled, previewUrl: `/api/video/reels/${assembled.filename}?inline=1` });
      setRestoredWithPack(false);
      setPublishResult(undefined);
      const packCaption = formatPackCaption(pack);
      const defaultCaption = (publishCaption.trim() || packCaption || script.trim() || pack?.dailyConcept || topic.trim()).slice(0, 2200);
      setPublishCaption(defaultCaption);
      scrollToSection('reels-upload-step');
    });
  }

  useEffect(() => {
    if (!publishResult?.externalId || publishResult.status !== 'UNCERTAIN') {
      setIgPolling(false);
      return;
    }
    let cancelled = false;
    let attempts = 0;
    const maxAttempts = 12; // 60s total at 5s interval
    const extId = publishResult.externalId;
    const file = publishResult.filename;
    setIgPolling(true);
    const timer = window.setInterval(() => {
      if (cancelled) return;
      attempts += 1;
      void apiRequest<PublishResult>(
        `/api/video/reels/publish-status/${encodeURIComponent(extId)}`,
        'GET',
        15_000,
      )
        .then(next => {
          if (cancelled) return;
          if (next.status === 'PUBLISHED' || next.permalink) {
            setIgPolling(false);
            window.clearInterval(timer);
            updatePublishResult({ ...next, status: 'PUBLISHED', filename: file });
          } else if (next.status === 'FAILED') {
            setIgPolling(false);
            window.clearInterval(timer);
            updatePublishResult({ ...next, filename: file });
          } else if (attempts >= maxAttempts) {
            setIgPolling(false);
            window.clearInterval(timer);
          }
        })
        .catch(() => {
          if (!cancelled && attempts >= maxAttempts) {
            setIgPolling(false);
            window.clearInterval(timer);
          }
        });
    }, 5_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [publishResult?.externalId, publishResult?.status, publishResult?.filename]);

  function updatePublishResult(result: PublishResult) {
    setPublishResult(result);
    if (result.status === 'PUBLISHED') window.dispatchEvent(new Event('reels:published'));
  }

  function createCover(mode: 'auto' | 'flux') {
    if (!reel) return;
    void run('publish', async () => {
      await apiRequest(`/api/video/reels/${reel.filename}/cover/${mode}`, 'POST', 90_000, {
        title: (pack?.coldOpenHook ?? idea?.coldOpenHook ?? '').slice(0, 200),
        ...(mode === 'flux' ? { concept: (pack?.dailyConcept ?? topic).slice(0, 600) } : {}),
      });
      setReel({ ...reel, coverReady: true });
      setCoverVersion(version => version + 1);
    });
  }

  const recommendedHookStyle = idea?.recommendedHookStyle;
  const visibleDurations = showMoreDurations
    ? [...PRIMARY_DURATIONS, ...EXTRA_DURATIONS].sort((a, b) => a - b)
    : [...PRIMARY_DURATIONS];

  return <section className="reels-studio" aria-label="Instagram Reels studiyasi">
    <div className="reels-mode-bar" role="tablist" aria-label="Reels studiyasi rejimi">
      <button
        type="button"
        role="tab"
        aria-selected={studioMode === 'auto'}
        className={`reels-mode-tab${studioMode === 'auto' ? ' is-active' : ''}`}
        onClick={() => setStudioMode('auto')}
      >
        ⚡ Avto-Reel
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={studioMode === 'pro'}
        className={`reels-mode-tab${studioMode === 'pro' ? ' is-active' : ''}`}
        onClick={() => setStudioMode('pro')}
      >
        🛠️ Qo‘lda montaj (Pro)
      </button>
    </div>

    {studioMode === 'auto' ? (
      <div className="reels-auto-shell">
        <article className="reels-card reels-auto-create-card">
          <div className="reels-idea-header">
            <div className="reels-step-heading">
              <h3>⚡ Avto-Reel yaratish</h3>
              {idea?.title && (
                <small style={{ opacity: 0.8 }}>
                  Bugungi trend: <strong>{idea.title}</strong>
                </small>
              )}
            </div>
            <div className="studio-btn-row" style={{ gap: 8 }}>
              <button
                type="button"
                className="studio-btn studio-btn--sm"
                disabled={!!busy || ideaRefreshing}
                onClick={() => void refreshIdea(true)}
              >
                <RefreshCw size={13} className={ideaRefreshing ? 'reels-spin' : undefined} aria-hidden="true" />
                {ideaRefreshing ? 'Yangilanmoqda…' : 'Boshqa g‘oya'}
              </button>
              {reel && (
                <button
                  type="button"
                  className="studio-btn studio-btn--sm reels-reset-btn"
                  disabled={!!busy}
                  onClick={() => { resetSession(); setTelegramPublishResult(undefined); }}
                >
                  <RotateCcw size={13} aria-hidden="true" />
                  Tozalash
                </button>
              )}
            </div>
          </div>

          <div className="reels-auto-topic-row">
            <input
              type="text"
              className="studio-input"
              value={editedTopic ?? ''}
              disabled={!!busy}
              placeholder={idea?.title ? `Bo‘sh qoldirsangiz: “${idea.title}”` : 'Mavzu yozing (bo‘sh qoldirsa avtomatik trend g‘oya topadi)…'}
              aria-label="Reel mavzusi"
              onChange={(event) => setEditedTopic(event.target.value)}
            />
            <button
              type="button"
              className="studio-btn studio-btn--primary reels-auto-primary-cta"
              disabled={!!busy || ideaRefreshing}
              onClick={() => generateAutoPixabay(editedTopic?.trim() || undefined)}
            >
              {busy === 'pixabay' && <Loader2 size={15} className="reels-spin" aria-hidden="true" />}
              {busy === 'pixabay' ? 'Avto-Reel yig‘ilmoqda…' : '⚡ Avto-Reel yaratish'}
            </button>
          </div>

          <div className="studio-btn-row reels-auto-controls-row" style={{ gap: 8 }}>
            <div className="reels-language-switch" role="group" aria-label="Avto-Reel formati">
              <button type="button" className="studio-btn studio-btn--sm" aria-pressed={editMode === 'informative_en'} disabled={!!busy}
                onClick={() => setEditMode('informative_en')}>🎓 Foydali (45–75s)</button>
              <button type="button" className="studio-btn studio-btn--sm" aria-pressed={editMode === 'pro_edit'} disabled={!!busy}
                onClick={() => setEditMode('pro_edit')}>🔥 Pro Edit (12s)</button>
              <button type="button" className="studio-btn studio-btn--sm" aria-pressed={editMode === 'voiceover'} disabled={!!busy}
                onClick={() => setEditMode('voiceover')}>🎙️ Qisqa (20s)</button>
            </div>
            {(language === 'en' || editMode === 'informative_en') && enVoices.length > 0 && (() => {
              const activeVoice = enVoices.find(v => v.voiceId === autoVoiceId) ?? enVoices[0];
              const isPlaying = Boolean(activeVoice && previewingVoiceId === activeVoice.voiceId);
              return (
                <div className="reels-language-switch" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  <label htmlFor="auto-mode-voice-select" style={{ fontSize: 12, opacity: 0.85, whiteSpace: 'nowrap' }}>🎙️ Ovoz</label>
                  <select
                    id="auto-mode-voice-select"
                    className="studio-select"
                    style={{ height: 30, fontSize: 12, padding: '2px 8px', minWidth: 150, maxWidth: 230 }}
                    value={activeVoice?.voiceId ?? ''}
                    disabled={!!busy}
                    onChange={e => selectAutoVoice(e.target.value)}
                  >
                    {enVoices.map(v => {
                      const tag = [v.labels.accent, v.labels.age, v.labels.description].filter(Boolean).slice(0, 2).join(' · ');
                      return (
                        <option key={v.voiceId} value={v.voiceId}>
                          {tag ? `${v.name} (${tag})` : v.name}
                        </option>
                      );
                    })}
                  </select>
                  {activeVoice && (
                    <button
                      type="button"
                      className="studio-btn studio-btn--sm"
                      title="Ovozni bepul tinglash (0 kredit)"
                      aria-label={isPlaying ? 'Ovoz namunasini to‘xtatish' : 'Ovoz namunasini tinglash'}
                      onClick={() => toggleVoicePreview(activeVoice)}
                    >
                      {isPlaying ? '⏸️' : '▶️'}
                    </button>
                  )}
                  {voicePreviewError && <small style={{ color: '#f87171', fontSize: 11 }}>{voicePreviewError}</small>}
                </div>
              );
            })()}
          </div>
          {error && errorScope === 'pixabay' && <p className="panel-note" data-tone="danger" role="alert">{error}</p>}
          {ideaError && <p className="panel-note" data-tone="danger" role="alert">{ideaError}</p>}
        </article>

        <article className="reels-card reels-auto-preview-card" aria-label="Tayyor Reel preview va nashr">
          <div className="reels-auto-preview-grid">
            <div className="reels-auto-video-col">
              {reel ? (
                <video
                  key={reel.filename}
                  className="reels-preview"
                  controls
                  playsInline
                  preload="metadata"
                  aria-label="Tayyor Reel"
                  src={`/api/video/reels/${reel.filename}?inline=1`}
                />
              ) : (
                <div className="reels-preview-placeholder">
                  {busy === 'pixabay' ? 'Video yig‘ilmoqda…' : 'Avto-Reel bu yerda chiqadi'}
                </div>
              )}
              {reel && (
                <a className="studio-btn studio-btn--sm" href={`/api/video/reels/${reel.filename}`} download style={{ justifySelf: 'start' }}>
                  MP4 yuklab olish ({Math.round(reel.durationSec)}s)
                </a>
              )}
            </div>

            <div className="reels-auto-publish-col">
              <div className="reels-idea-header">
                <h3><label htmlFor="auto-reels-caption">Izoh (Caption &amp; teglar)</label></h3>
                <button type="button" className="studio-btn studio-btn--sm" disabled={!publishCaption.trim()}
                  onClick={() => void copy('caption', publishCaption)}>
                  {copied === 'caption' ? <Check size={14} /> : <Copy size={14} />}
                  {copied === 'caption' ? 'Nusxalandi' : 'Nusxalash'}
                </button>
              </div>
              <textarea
                id="auto-reels-caption"
                rows={4}
                maxLength={2200}
                value={publishCaption}
                disabled={busy === 'publish' || busy === 'publish_tg'}
                placeholder="Avto-Reel tayyor bo‘lgach izoh avtomatik yoziladi…"
                onChange={event => setPublishCaption(event.target.value)}
              />
              <small>{publishCaption.length} / 2200</small>

              <div className="reels-auto-publish-actions">
                <button
                  type="button"
                  className="studio-btn studio-btn--primary"
                  disabled={!!busy || igPolling || !reel || !publishCaption.trim() || !reel.coverReady || publishResult?.status === 'PUBLISHED'}
                  onClick={() => {
                    if (!reel) return;
                    void run('publish', async () => {
                      const result = await apiRequest<PublishResult>('/api/video/reels/publish', 'POST', 180_000, {
                        filename: reel.filename,
                        caption: publishCaption.trim(),
                      });
                      updatePublishResult(result);
                    });
                  }}
                >
                  {(busy === 'publish' || igPolling) && <Loader2 size={15} className="reels-spin" aria-hidden="true" />}
                  {publishResult?.status === 'PUBLISHED'
                    ? '✅ Instagram’ga joylandi'
                    : igPolling || publishResult?.status === 'UNCERTAIN'
                      ? '⏳ Instagram’ga yuklanmoqda…'
                      : '📲 Instagram’ga joylash'}
                </button>

                <button
                  type="button"
                  className="studio-btn"
                  disabled={!!busy || !reel || telegramPublishResult?.status === 'PUBLISHED'}
                  onClick={publishCurrentReelToTelegram}
                >
                  {busy === 'publish_tg' && <Loader2 size={15} className="reels-spin" aria-hidden="true" />}
                  {telegramPublishResult?.status === 'PUBLISHED' ? '✅ Telegram’ga joylandi' : '✈️ Telegram’ga ham joylash'}
                </button>
              </div>

              {publishResult && (
                <p
                  className="panel-note"
                  data-tone={
                    publishResult.status === 'PUBLISHED'
                      ? 'success'
                      : publishResult.status === 'FAILED'
                        ? 'danger'
                        : undefined
                  }
                  role="status"
                >
                  {publishResult.status === 'PUBLISHED'
                    ? '✅ Instagram’ga joylandi.'
                    : publishResult.status === 'FAILED'
                      ? '❌ Instagram nashri bajarilmadi.'
                      : '⏳ Instagram’ga yuklanmoqda… (status avtomatik tekshirilmoqda)'}{' '}
                  {publishResult.permalink && (
                    <a href={publishResult.permalink} target="_blank" rel="noreferrer">Instagram’da ko‘rish ↗</a>
                  )}
                </p>
              )}
              {telegramPublishResult && (
                <p className="panel-note" data-tone="success" role="status">
                  Telegram: Video kanalga joylandi.{' '}
                  {telegramPublishResult.permalink && (
                    <a href={telegramPublishResult.permalink} target="_blank" rel="noreferrer">Telegram’da ko‘rish ↗</a>
                  )}
                </p>
              )}
              {error && (errorScope === 'publish' || errorScope === 'publish_tg') && (
                <p className="panel-note" data-tone="danger" role="alert">{error}</p>
              )}
            </div>
          </div>
        </article>

        <div className="reels-auto-accordions">
          <details className="reels-card reels-custom-idea">
            <summary>
              👤 Host kliplar <span className="reels-badge">{hostClips.length}</span>
            </summary>
            <div className="reels-step-panel" style={{ marginTop: 10 }}>
              <p className="panel-note">
                5–10 soniyalik Kirish (Hook) va Yakun (Like &amp; Follow) videolarini (MP4, ≤25 MB) yuklang — Avto-Reel boshi va oxirida ovozsiz avtomatik ishlatiladi.
              </p>
              <div className="reels-language-switch" role="group" aria-label="Boshlovchi kino filtri">
                <button type="button" className="studio-btn studio-btn--sm" aria-pressed={hostStylize === 'none'} disabled={hostBusy}
                  onClick={() => void changeHostStylize('none')}>Oddiy</button>
                <button type="button" className="studio-btn studio-btn--sm" aria-pressed={hostStylize === 'dark_noir'} disabled={hostBusy}
                  onClick={() => void changeHostStylize('dark_noir')}>Dark Noir</button>
                <button type="button" className="studio-btn studio-btn--sm" aria-pressed={hostStylize === 'cyber_dark'} disabled={hostBusy}
                  onClick={() => void changeHostStylize('cyber_dark')}>Cyber Dark</button>
              </div>
              {hostError && <p className="panel-note" data-tone="danger" role="alert">{hostError}</p>}
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
                {([
                  { role: 'hook' as const, label: '🎬 Kirish (Hook)', clip: hostClips.find(c => c.role === 'hook') ?? hostClips.find(c => c.role === 'both') },
                  { role: 'outro' as const, label: '👋 Yakun (Like & Follow)', clip: hostClips.find(c => c.role === 'outro') },
                ]).map(({ role, label, clip: slotClip }) => (
                  <div key={role} style={{ display: 'grid', gap: 8, padding: 10, borderRadius: 12, border: '1px solid var(--border-color)', background: 'var(--bg-primary)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                      <strong style={{ fontSize: 13 }}>{label}</strong>
                      <label className="studio-btn studio-btn--sm" style={{ cursor: hostBusy ? 'wait' : 'pointer' }}>
                        {hostBusy ? 'Yuklanmoqda…' : slotClip ? 'Almashtirish' : 'MP4 yuklash'}
                        <input
                          type="file"
                          accept="video/mp4,.mp4"
                          hidden
                          disabled={hostBusy}
                          onChange={(event) => {
                            const selected = event.target.files?.[0];
                            event.target.value = '';
                            void uploadHostClipFile(selected, role);
                          }}
                        />
                      </label>
                    </div>
                    {slotClip ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <video
                          controls
                          muted
                          playsInline
                          src={`/api/video/host-clips/${encodeURIComponent(slotClip.id)}/preview`}
                          style={{ width: 120, height: 76, borderRadius: 8, objectFit: 'cover', background: '#000' }}
                        />
                        <div style={{ flex: 1, minWidth: 0, display: 'grid', gap: 6 }}>
                          <small style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{slotClip.title}</small>
                          <button type="button" className="studio-btn studio-btn--sm" disabled={hostBusy}
                            onClick={() => void removeHostClip(slotClip.id)}>O‘chirish</button>
                        </div>
                      </div>
                    ) : (
                      <small className="panel-note">Hali yuklanmagan</small>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </details>

          <details className="reels-card reels-custom-idea">
            <summary>
              🎵 Musiqalar <span className="reels-badge">{library?.length ?? 0}</span>
            </summary>
            <div className="reels-step-panel" style={{ marginTop: 10 }}>
              <StudioFileInput
                key={`auto-music-${musicResetKey}`}
                label="Yangi fon musiqasi yuklash (MP3)"
                name="auto-library-upload"
                accept="audio/mpeg,.mp3"
                placeholder="MP3 fayl tanlash"
                disabled={!!busy}
                onFilesChange={([file]) => {
                  if (!file) return;
                  void run('library', async () => {
                    try {
                      const upload = new FormData();
                      upload.set('music', file);
                      const saved = await apiRequest<MusicTrack>('/api/video/music/library', 'POST', 60_000, upload);
                      setLibrary(current => [saved, ...(current ?? []).filter(track => track.filename !== saved.filename)]);
                      setLibraryTrackName(saved.filename);
                      setGeneratedMusic(undefined);
                    } finally {
                      setMusicResetKey(current => current + 1);
                    }
                  });
                }}
              />
              {library?.length ? (
                <div className="reels-music-tracks">
                  {library.map(track => (
                    <button key={track.filename} type="button"
                      className="studio-btn studio-btn--sm" aria-pressed={track.filename === libraryTrack?.filename}
                      disabled={!!busy} onClick={() => {
                        setLibraryTrackName(track.filename === libraryTrackName ? undefined : track.filename);
                        setGeneratedMusic(undefined);
                      }}>{track.title}</button>
                  ))}
                </div>
              ) : (
                <small className="panel-note">Saqlangan MP3 musiqalar Avto-Reel’larda avtomatik navbatma-navbat ishlatiladi.</small>
              )}
              {libraryTrack && <audio key={libraryTrack.filename} controls preload="none" aria-label={libraryTrack.title}
                src={`/api/video/music/library/${encodeURIComponent(libraryTrack.filename)}`} />}
            </div>
          </details>
        </div>
      </div>
    ) : <>
    <nav className="reels-section-nav" aria-label="Reel bo‘limlari">
      {REEL_SECTIONS.map(({ id, label }, index) => {
        const complete = index === 0 ? Boolean(pack) : index === 1 ? Boolean(promptsReviewed || voice || reel) : publishResult?.status === 'PUBLISHED';
        return <a className="studio-btn studio-btn--sm" key={id} href={`#${id}`}
          onClick={event => { event.preventDefault(); scrollToSection(id); }}>
          <span>{label}</span>{complete && <Check size={16} className="reels-step-check" aria-label="Bajarildi" />}
        </a>;
      })}
    </nav>
    <section className="reels-step-panel" id="reels-step-idea" data-section="idea" aria-labelledby="reels-idea-heading">
    <h2 className="reels-section-title" id="reels-idea-heading"><span className="reels-section-badge">1-qadam</span> G‘oya</h2>
    <article className="reels-card">
      <div className="studio-btn-row" style={{ gap: 10 }}>
        <div className="reels-language-switch" role="group" aria-label="Reel tili">
          <button type="button" className="studio-btn studio-btn--sm" aria-pressed={language === 'uz'} disabled={!!busy}
            onClick={() => switchLanguage('uz')}>🇺🇿 O‘zbekcha</button>
          <button type="button" className="studio-btn studio-btn--sm" aria-pressed={language === 'en'} disabled={!!busy}
            onClick={() => switchLanguage('en')}>🇺🇸 English</button>
        </div>
        <div className="reels-language-switch" role="group" aria-label="Avto-Reel formati">
          <button type="button" className="studio-btn studio-btn--sm" aria-pressed={editMode === 'informative_en'} disabled={!!busy}
            onClick={() => setEditMode('informative_en')}>🎓 Foydali (45–75s)</button>
          <button type="button" className="studio-btn studio-btn--sm" aria-pressed={editMode === 'pro_edit'} disabled={!!busy}
            onClick={() => setEditMode('pro_edit')}>🔥 Pro Edit (12s)</button>
          <button type="button" className="studio-btn studio-btn--sm" aria-pressed={editMode === 'voiceover'} disabled={!!busy}
            onClick={() => setEditMode('voiceover')}>🎙️ Qisqa (20s)</button>
        </div>
        {(language === 'en' || editMode === 'informative_en') && enVoices.length > 0 && (() => {
          const activeVoice = enVoices.find(v => v.voiceId === autoVoiceId) ?? enVoices[0];
          const isPlaying = Boolean(activeVoice && previewingVoiceId === activeVoice.voiceId);
          return (
            <div className="reels-language-switch" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <label htmlFor="auto-reel-voice-select" style={{ fontSize: 12, opacity: 0.85, whiteSpace: 'nowrap' }}>🎙️ Ovoz</label>
              <select
                id="auto-reel-voice-select"
                className="studio-select"
                style={{ height: 30, fontSize: 12, padding: '2px 8px', minWidth: 150, maxWidth: 230 }}
                value={activeVoice?.voiceId ?? ''}
                disabled={!!busy}
                onChange={e => selectAutoVoice(e.target.value)}
              >
                {enVoices.map(v => {
                  const tag = [v.labels.accent, v.labels.age, v.labels.description].filter(Boolean).slice(0, 2).join(' · ');
                  return (
                    <option key={v.voiceId} value={v.voiceId}>
                      {tag ? `${v.name} (${tag})` : v.name}
                    </option>
                  );
                })}
              </select>
              {activeVoice && (
                <button
                  type="button"
                  className="studio-btn studio-btn--sm"
                  title="Ovozni bepul tinglash (0 kredit)"
                  aria-label={isPlaying ? 'Ovoz namunasini to‘xtatish' : 'Ovoz namunasini tinglash'}
                  onClick={() => toggleVoicePreview(activeVoice)}
                >
                  {isPlaying ? '⏸️' : '▶️'}
                </button>
              )}
              {voicePreviewError && (
                <small style={{ color: '#f87171', fontSize: 11 }}>{voicePreviewError}</small>
              )}
            </div>
          );
        })()}
      </div>
      <div className="reels-idea-header">
        <div className="reels-step-heading">
          <h3>Bugungi trend g‘oya</h3>
        </div>
        <div className="reels-idea-badges">
          {idea?.format && <span className="reels-badge">Bugungi format: {REEL_FORMAT_LABELS[idea.format]}</span>}
          {idea && (
            <span className="reels-badge reels-badge--accent">
              {editMode === 'informative_en'
                ? `Tavsiya: 45–75s · ${idea.recommendedClipCount ?? 9} klip`
                : editMode === 'pro_edit'
                  ? 'Tavsiya: 12s · 6 klip'
                  : 'Tavsiya: 20s · 3 klip'}
            </span>
          )}
          {idea && recommendedHookStyle && (
            <span className="reels-badge">{hookStyleLabels[recommendedHookStyle]}</span>
          )}
          {(pack || reel) && (
            <button
              type="button"
              className="studio-btn studio-btn--sm reels-reset-btn"
              disabled={!!busy}
              onClick={resetSession}
            >
              <RotateCcw size={13} aria-hidden="true" />
              Yangi Reel (tozalash)
            </button>
          )}
        </div>
      </div>
      {idea ? <>
        {idea.title && <p className="reels-idea-title">{idea.title}</p>}
        <p>{idea.angle ?? idea.dailyConcept}</p>
        <p className="reels-idea-hook"><strong>Hook:</strong> “{idea.coldOpenHook}”</p>
        {idea.whyTrending && <small className="reels-idea-why">{idea.whyTrending}</small>}
        <div className="studio-btn-row">
          <button
            type="button"
            className="studio-btn reels-pixabay-cta"
            disabled={!!busy || ideaRefreshing}
            onClick={() => generateAutoPixabay(idea.angle ?? idea.dailyConcept)}
          >
            {busy === 'pixabay' && <Loader2 size={15} className="reels-spin" aria-hidden="true" />}
            {busy === 'pixabay'
              ? 'Pixabay Avto-Reel yig‘ilmoqda…'
              : '🎬 Pixabay Avto-Reel (1 klik · 0 kredit)'}
          </button>
          <button
            type="button"
            className="studio-btn studio-btn--primary"
            disabled={!!busy || ideaRefreshing}
            onClick={() => generateFromIdea(idea)}
          >
            {busy === 'pack'
              ? <Loader2 size={15} className="reels-spin" aria-hidden="true" />
              : <Sparkles size={15} aria-hidden="true" />}
            {busy === 'pack' ? 'Promptlar tayyorlanmoqda…' : 'Shu g‘oyadan 8s promptlar yaratish'}
          </button>
          <button type="button" className="studio-btn" disabled={!!busy || ideaRefreshing} onClick={() => void refreshIdea(true)}>
            <RefreshCw size={14} className={ideaRefreshing ? 'reels-spin' : undefined} aria-hidden="true" />
            {ideaRefreshing ? 'Yangilanmoqda…' : 'Boshqa g‘oya'}
          </button>
        </div>
        {error && errorScope === 'pixabay' && <p className="panel-note" data-tone="danger" role="alert">{error}</p>}
        {ideaError && <p className="panel-note" data-tone="danger" role="alert">{ideaError}</p>}
      </> : ideaError ? <>
        <p className="panel-note" data-tone="danger" role="alert">{ideaError}</p>
        <button type="button" className="studio-btn" disabled={ideaRefreshing} onClick={() => void refreshIdea(false)}>
          {ideaRefreshing ? 'Urinilmoqda…' : 'Qayta urinish'}
        </button>
      </> : <p className="reels-inline-status" role="status">
        <Loader2 size={15} className="reels-spin" aria-hidden="true" />
        G‘oya tayyorlanmoqda…
      </p>}
    </article>

    <details className="reels-card reels-custom-idea">
      <summary>👤 Kanal Boshlovchisi (Host Clip){hostClips.length ? ` · ${hostClips.length} ta saqlangan` : ''}</summary>
      <div className="reels-step-panel" style={{ marginTop: 10 }}>
        <p className="panel-note">
          5–10 soniyalik Kirish (Hook) va Yakun (Like &amp; Follow) videolarini (MP4, ≤25 MB) yuklang — Avto-Reel boshi va oxirida ovozsiz avtomatik ishlatiladi.
        </p>
        <div className="reels-language-switch" role="group" aria-label="Boshlovchi kino filtri">
          <button type="button" className="studio-btn studio-btn--sm" aria-pressed={hostStylize === 'none'} disabled={hostBusy}
            onClick={() => void changeHostStylize('none')}>Oddiy</button>
          <button type="button" className="studio-btn studio-btn--sm" aria-pressed={hostStylize === 'dark_noir'} disabled={hostBusy}
            onClick={() => void changeHostStylize('dark_noir')}>Dark Noir</button>
          <button type="button" className="studio-btn studio-btn--sm" aria-pressed={hostStylize === 'cyber_dark'} disabled={hostBusy}
            onClick={() => void changeHostStylize('cyber_dark')}>Cyber Dark</button>
        </div>
        {hostError && <p className="panel-note" data-tone="danger" role="alert">{hostError}</p>}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
          {([
            { role: 'hook' as const, label: '🎬 Kirish (Hook)', clip: hostClips.find(c => c.role === 'hook') ?? hostClips.find(c => c.role === 'both') },
            { role: 'outro' as const, label: '👋 Yakun (Like & Follow)', clip: hostClips.find(c => c.role === 'outro') },
          ]).map(({ role, label, clip: slotClip }) => (
            <div key={role} style={{ display: 'grid', gap: 8, padding: 10, borderRadius: 12, border: '1px solid var(--border-color)', background: 'var(--bg-primary)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                <strong style={{ fontSize: 13 }}>{label}</strong>
                <label className="studio-btn studio-btn--sm" style={{ cursor: hostBusy ? 'wait' : 'pointer' }}>
                  {hostBusy ? 'Yuklanmoqda…' : slotClip ? 'Almashtirish' : 'MP4 yuklash'}
                  <input
                    type="file"
                    accept="video/mp4,.mp4"
                    hidden
                    disabled={hostBusy}
                    onChange={(event) => {
                      const selected = event.target.files?.[0];
                      event.target.value = '';
                      void uploadHostClipFile(selected, role);
                    }}
                  />
                </label>
              </div>
              {slotClip ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                  <video
                    controls
                    muted
                    playsInline
                    src={`/api/video/host-clips/${encodeURIComponent(slotClip.id)}/preview`}
                    style={{ width: 120, height: 76, borderRadius: 8, objectFit: 'cover', background: '#000' }}
                  />
                  <div style={{ flex: 1, minWidth: 0, display: 'grid', gap: 6 }}>
                    <small style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{slotClip.title}</small>
                    <button
                      type="button"
                      className="studio-btn studio-btn--sm"
                      disabled={hostBusy}
                      onClick={() => void removeHostClip(slotClip.id)}
                    >
                      O‘chirish
                    </button>
                  </div>
                </div>
              ) : (
                <small className="panel-note">Hali yuklanmagan</small>
              )}
            </div>
          ))}
        </div>
      </div>
    </details>

    <details className="reels-card reels-custom-idea">
      <summary>O‘z mavzuimni yozish</summary>
      <form className="reels-step-panel" onSubmit={event => { event.preventDefault(); create(topic); }}>
      <div className="reels-duration-row" role="group" aria-label="Davomiylik">
        {visibleDurations.map(seconds =>
          <button
            type="button"
            key={seconds}
            className="studio-btn studio-btn--sm"
            aria-pressed={durationSec === seconds}
            disabled={!!busy}
            onClick={() => setDuration(seconds)}
          >
            {seconds}s · {seconds / 8} klip
          </button>)}
        <button
          type="button"
          className="studio-btn studio-btn--sm reels-more-btn"
          aria-expanded={showMoreDurations}
          disabled={!!busy}
          onClick={() => setShowMoreDurations(current => !current)}
        >
          {showMoreDurations ? 'Kamroq' : 'Ko‘proq'}
        </button>
      </div>
      <label className="studio-field">Mavzu
        <textarea
          className="reels-topic-input"
          rows={2}
          value={topic}
          maxLength={600}
          required
          disabled={!!busy}
          placeholder="Masalan: Dasturchilar vaqtini tejaydigan 3 ta oddiy AI odati…"
          onChange={event => setEditedTopic(event.target.value)}
        />
      </label>
      <div className="reels-fields">
        <label className="studio-field">Kadr formati
          <select value={aspectRatio} disabled={!!busy} onChange={event => setAspectRatio(event.target.value as typeof aspectRatio)}>
            <option value="9:16">9:16 · Vertikal</option><option value="16:9">16:9 · Gorizontal</option>
          </select>
        </label>
        <label className="studio-field">Boshlanish uslubi
          <select value={hookStyle} disabled={!!busy} onChange={event => setHookStyle(event.target.value as HookStyle)}>
            <option value="cold_open">Cold Open</option><option value="question">Savol</option><option value="contrarian">Kutilmagan fikr</option>
          </select>
        </label>
        <label className="studio-field">Musiqa uslubi
          <select value={musicStyle} disabled={!!busy} onChange={event => setMusicStyle(event.target.value as MusicStyle)}>
            {Object.entries(MUSIC_STYLE_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
      </div>
      <div className="studio-btn-row">
        <button className="studio-btn studio-btn--primary" disabled={!!busy || !topic.trim()}>
          {busy === 'pack'
            ? <Loader2 size={15} className="reels-spin" aria-hidden="true" />
            : <Sparkles size={15} aria-hidden="true" />}
          {busy === 'pack' ? 'Yaratilmoqda…' : '8s promptlarni yaratish'}
        </button>
      </div>
      </form>
    </details>
    {error && errorScope === 'pack' && <p className="panel-note" data-tone="danger" role="alert">{error}</p>}
    </section>

    <section className="reels-step-panel" id="reels-step-prompts" data-section="prompts" aria-labelledby="reels-prompts-heading">
    <h2 className="reels-section-title" id="reels-prompts-heading"><span className="reels-section-badge">2-qadam</span> Prompt &amp; Ovoz</h2>
    {!pack ? <div className="reels-card">
      <p>Promptlarni tayyorlash uchun g‘oya tanlang.</p>
      <button type="button" className="studio-btn" onClick={() => scrollToSection('reels-step-idea')}>G‘oyaga qaytish</button>
    </div> : <>
      <article className="reels-card reels-anchor">
        <div className="reels-idea-header">
          <div className="reels-step-heading">
            <h3>Google Flow Promptlari ({pack.clips.length} klip · {pack.durationSec}s)</h3>
            {(pack.musicStyle || pack.editPlan?.musicMood) && (
              <span className="reels-badge">{pack.musicStyle ? MUSIC_STYLE_LABELS[pack.musicStyle] : pack.editPlan?.musicMood}</span>
            )}
          </div>
          <button
            type="button"
            className="studio-btn studio-btn--primary"
            onClick={() => void copy('all', [
              pack.dailyConcept, pack.coldOpenHook, pack.visualAnchor,
              ...pack.clips.map(clip => [clip.timecode, clip.title, clip.flowPrompt, clip.voiceover ?? clip.voiceoverUz, clip.transitionTip].join('\n')),
              pack.musicPrompt, script,
            ].join('\n\n'))}
          >
            {copied === 'all' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            {copied === 'all' ? 'Nusxalandi' : 'Hammasini nusxalash'}
          </button>
        </div>
        <div className="reels-hook-banner">
          <span className="reels-hook-label">Cold Open · 0–2s</span>
          <strong>“{pack.coldOpenHook}”</strong>
        </div>
        <details className="reels-anchor-details">
          <summary>Style Anchor · {pack.aspectRatio}</summary>
          <p lang="en">{pack.visualAnchor}</p>
        </details>
      </article>

      <div className="reels-clip-grid">
      {pack.clips.map(clip => <article className="reels-card reels-clip-card" key={clip.index}>
        <div className="reels-idea-header">
          <div className="reels-step-heading">
            <span className="reels-timecode">{clip.timecode.replace('-', '–')}</span>
            <h3>{clip.index}-klip · {clip.title}</h3>
          </div>
          <button
            type="button"
            className="studio-btn studio-btn--primary"
            onClick={() => void copy(String(clip.index), clip.flowPrompt)}
          >
            {copied === String(clip.index) ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
            {copied === String(clip.index) ? 'Nusxalandi' : 'Promptni nusxalash'}
          </button>
        </div>
        <div className="reels-voice-line">
          <span className="reels-voice-tag">{language === 'en' ? 'English voiceover:' : 'O‘zbekcha ovoz:'}</span>
          <span lang={language}>{clip.voiceover ?? clip.voiceoverUz}</span>
        </div>
        <details className="reels-anchor-details">
          <summary>Inglizcha Flow prompti</summary>
          <p className="reels-prompt" lang="en">{clip.flowPrompt}</p>
          <small>{clip.transitionTip}</small>
        </details>
      </article>)}

      </div>
      <div className="reels-media-grid">
        <article className="reels-card reels-music-card">
          <h3>Google Flow Music</h3>
          <details className="reels-anchor-details">
            <summary>Musiqa prompti</summary>
            <p className="reels-prompt" lang="en">{pack.musicPrompt}</p>
          </details>
          <div className="studio-btn-row">
            <button type="button" className="studio-btn" onClick={() => void copy('music', pack.musicPrompt)}>
              {copied === 'music' ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
              {copied === 'music' ? 'Nusxalandi' : 'Musiqa promptini nusxalash'}
            </button>
            <button type="button" className="studio-btn" disabled={!!busy || !available}
              aria-describedby={available === false ? 'reels-music-unavailable' : undefined}
              onClick={() => void run('music', async () => {
                const music = await apiRequest<Artifact>('/api/video/music', 'POST', 155_000, {
                  prompt: pack.musicPrompt.slice(0, 1000), durationSec: pack.durationSec,
                });
                setMusicResetKey(current => current + 1);
                setGeneratedMusic(music);
                setLibraryTrackName(undefined);
              })}>
              {busy === 'music' && <Loader2 size={14} className="reels-spin" aria-hidden="true" />}
              ElevenLabs musiqa (~{Math.ceil((pack.durationSec / 60) * 900)} kredit)
            </button>
          </div>
          {available === false && <small id="reels-music-unavailable">ElevenLabs yoqilmagan yoki API kaliti sozlanmagan.</small>}
          {pack.musicPrompt.length > 1000 && <small>ElevenLabs uchun promptning dastlabki 1000 belgisi ishlatiladi.</small>}
          {error && errorScope === 'music' && <p className="panel-note" data-tone="danger" role="alert">{error}</p>}
          {generatedMusic && <audio controls preload="metadata" aria-label="Yaratilgan musiqani tinglash"
            src={`/api/video/reels/${generatedMusic.filename}?inline=1`} />}
        </article>

        <article className="reels-card reels-narration-card">
          <div className="reels-idea-header">
            <h3>ElevenLabs ovoz</h3>
            <button type="button" className="studio-btn studio-btn--sm" disabled={!script.trim()}
              aria-live="polite" onClick={() => void copy('voice-script', script)}>
              {copied === 'voice-script' ? 'Nusxalandi ✓' : <><Copy size={14} aria-hidden="true" />Matnni nusxalash</>}
            </button>
          </div>
          <label className="studio-field">Ovoz matni
            <textarea lang={language} rows={4} value={script} disabled={!!busy} onChange={event => {
              setVoiceText(event.target.value);
              setVoice(undefined);
            }} />
          </label>
          <small>{script.length} belgi · bir so‘rovda 600 tagacha</small>
          {available !== false && (
            <label className="studio-field">Ovoz
              <select
                value={selectedVoiceId}
                disabled={!!busy || (voicesStatus === 'idle' && voices.length === 0)}
                onChange={event => {
                  const next = event.target.value;
                  setSelectedVoiceId(next);
                  saveVoiceId(next, language);
                  setVoice(undefined);
                }}
              >
                {voices.length > 0 ? (
                  voices.map(item => (
                    <option key={item.voiceId} value={item.voiceId}>
                      {item.isUzbek ? `🇺🇿 ${item.name}` : item.name}{item.language ? ` · ${item.language}` : ''}
                    </option>
                  ))
                ) : voicesStatus === 'idle' ? (
                  <option value="">Ovozlar yuklanmoqda…</option>
                ) : language === 'en' ? (
                  <option value="">Tayyor inglizcha ovoz topilmadi</option>
                ) : (
                  <option value={selectedVoiceId}>
                    {selectedVoiceId ? `Standart ovoz (${selectedVoiceId.slice(0, 8)}…)` : 'Standart ElevenLabs ovozi'}
                  </option>
                )}
              </select>
            </label>
          )}
          {voicesStatus === 'error' && available && (
            <small>{language === 'en' ? 'Ovozlar ro‘yxati yuklanmadi. MP3 yuklang yoki qayta urinib ko‘ring.' : 'Ovozlar ro‘yxati yuklanmadi — standart ElevenLabs ovozi ishlatiladi.'}</small>
          )}
          {available === false && <small>ElevenLabs yoqilmagan yoki API kaliti sozlanmagan.</small>}
          <div className="studio-btn-row">
            {language === 'uz' && <button type="button" className="studio-btn studio-btn--primary"
              onClick={() => { setPromptsReviewed(true); scrollToSection('reels-upload-step'); }}>Ovoz MP3 yuklash</button>}
            <button type="button" className={`studio-btn${language === 'en' ? ' studio-btn--primary' : ''}`}
              disabled={!!busy || !available || !script.trim() || script.length > 600 || (language === 'en' && !selectedVoiceId)}
              onClick={() => void run('voice', async () => {
                const generated = await apiRequest<Artifact>('/api/video/voiceover', 'POST', 90_000, {
                  text: script,
                  language,
                  voiceId: selectedVoiceId || undefined,
                });
                setVoiceUploadResetKey(current => current + 1);
                setHasCustomVoice(false);
                setVoice(generated);
                scrollToSection('reels-upload-step');
              })}>
              {busy === 'voice' && <Loader2 size={14} className="reels-spin" aria-hidden="true" />}
              Ovoz yaratish (ElevenLabs)
            </button>
            {voice && <a className="studio-btn" href={`/api/video/reels/${voice.filename}`} download>MP3 yuklab olish</a>}
          </div>
          {error && errorScope === 'voice' && <p className="panel-note" data-tone="danger" role="alert">{error}</p>}
        </article>
      </div>

      {error && errorScope === 'pack' && <p className="panel-note" data-tone="danger" role="alert">{error}</p>}
      <button type="button" className="studio-btn studio-btn--primary reels-next-step" onClick={() => { setPromptsReviewed(true); scrollToSection('reels-upload-step'); }}>
        Montajga o‘tish
      </button>
    </>}
    </section>

    <section id="reels-upload-step" className="reels-step-panel" data-section="montage" aria-labelledby="reels-montage-heading">
      <h2 className="reels-section-title" id="reels-montage-heading"><span className="reels-section-badge">3-qadam</span> Montaj &amp; Nashr</h2>
      <div className="reels-montage">
      <form className="reels-card reels-montage-controls" onSubmit={submitAssembly}>
      <h3>Kliplar</h3>
      {restoredWithPack && pack && !reel && (
        <small className="reels-restored-note">
          Oldingi sessiya tiklandi — xom MP4 kliplarni brauzer xavfsizligi sababli qayta tanlash kerak.
        </small>
      )}
      {pack && pack.clips.length > 0 ? (
        <div className="reels-clip-row" key={`${clipsResetKey}:${pack.visualAnchor}`}>
          {pack.clips.slice(0, 8).map((clip, idx) => (
            <StudioFileInput
              key={`${clip.index}-${idx}`}
              label={`${idx + 1}-klip · ${clip.timecode.replace('-', '–')}`}
              name="clips"
              accept="video/mp4,.mp4"
              placeholder="MP4 klip tanlash"
              required
              disabled={!!busy}
            />
          ))}
        </div>
      ) : (
        <StudioFileInput
          key={clipsResetKey}
          label="Flow MP4 kliplari"
          name="clips"
          accept="video/mp4,.mp4"
          placeholder="1–8 ta MP4 klip tanlash"
          multiple
          required
          disabled={!!busy}
        />
      )}
      <h3>O‘tish va effekt</h3>
      <div className="reels-fields">
        <label className="studio-field">O‘tish uslubi (CapCut)
          <select name="transitionPreset" value={transitionPreset} disabled={!!busy}
            onChange={event => setTransitionPreset(event.target.value as TransitionPreset)}>
            {Object.entries(TRANSITION_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
        <label className="studio-field">Video effekti
          <select name="videoEffect" value={videoEffect} disabled={!!busy}
            onChange={event => setVideoEffect(event.target.value as VideoEffect)}>
            {Object.entries(VIDEO_EFFECT_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </label>
      </div>
      <h3>Musiqa va ovoz</h3>
      <div className="reels-fields">
        <div className="reels-music-upload" data-selected={Boolean(libraryTrack)}>
        <StudioFileInput
          key={musicResetKey}
          label="Musiqa MP3 (ixtiyoriy)"
          name="library-upload"
          accept="audio/mpeg,.mp3"
          placeholder={libraryTrack?.title ?? 'MP3 fayl tanlash'}
          disabled={!!busy}
          onFilesChange={([file]) => {
            if (!file) return;
            void run('library', async () => {
              try {
                const upload = new FormData();
                upload.set('music', file);
                const saved = await apiRequest<MusicTrack>('/api/video/music/library', 'POST', 60_000, upload);
                setLibrary(current => [saved, ...(current ?? []).filter(track => track.filename !== saved.filename)]);
                setLibraryTrackName(saved.filename);
                setGeneratedMusic(undefined);
              } finally {
                setMusicResetKey(current => current + 1);
              }
            });
          }}
        />
        </div>
        <StudioFileInput
          key={voiceUploadResetKey}
          label="Ovoz MP3"
          name="voice"
          accept="audio/mpeg,.mp3"
          placeholder="MP3 fayl tanlash"
          disabled={!!busy}
          onFilesChange={files => {
            setHasCustomVoice(files.length > 0);
            if (files.length) setVoice(undefined);
          }}
        />
      </div>
      <div className="reels-music-library">
        <h4>Saqlangan trend musiqalar</h4>
        {library?.length ? <div className="reels-music-tracks">
          {library.map(track => <button key={track.filename} type="button"
            className="studio-btn studio-btn--sm" aria-pressed={track.filename === libraryTrack?.filename}
            disabled={!!busy} onClick={() => {
              setLibraryTrackName(track.filename === libraryTrackName ? undefined : track.filename);
              setGeneratedMusic(undefined);
            }}>{track.title}</button>)}
        </div> : library && <small>MP3 yuklang va keyingi montajlarda qayta tanlang.</small>}
        {libraryTrack && <audio key={libraryTrack.filename} controls preload="none" aria-label={libraryTrack.title}
          src={`/api/video/music/library/${encodeURIComponent(libraryTrack.filename)}`} />}
        {busy === 'library' && <small role="status">Musiqa saqlanmoqda…</small>}
        {(errorScope === 'library' || (libraryError && !library)) &&
          <p className="panel-note" data-tone="danger" role="alert">{errorScope === 'library' ? error : libraryError}</p>}
      </div>
      {generatedMusic && <div className="studio-btn-row">
        <small>ElevenLabs musiqasi tanlandi.</small>
        <button type="button" className="studio-btn studio-btn--sm" disabled={!!busy}
          onClick={() => setGeneratedMusic(undefined)}>Musiqani olib tashlash</button>
      </div>}
      {(voice || hasCustomVoice) && (
        <div className="reels-voice-ready">
          <small>
            {hasCustomVoice
              ? 'Yuklangan ovoz MP3 montajga qo‘shiladi (API TTS ishlatilmaydi).'
              : 'ElevenLabs ovozi montajga qo‘shiladi.'}
          </small>
          {script.trim() ? <label className="video-legacy-check">
            <input
              type="checkbox"
              checked={autoCaptions}
              disabled={!!busy}
              onChange={event => setAutoCaptions(event.target.checked)}
            />
            Dinamik subtitrlar (CapCut uslubi)
          </label> : <small>Subtitrlar uchun o‘zbekcha ovoz matni kerak.</small>}
        </div>
      )}
      <div className="studio-btn-row">
        <button className="studio-btn studio-btn--primary reels-montage-cta" disabled={!!busy}>
          {busy === 'reel' && <Loader2 size={15} className="reels-spin" aria-hidden="true" />}
          {busy === 'reel' ? 'Montaj bajarilmoqda…' : 'Reels yig‘ish (1080×1920)'}
        </button>
      </div>
      {error && errorScope === 'reel' && <p className="panel-note" data-tone="danger" role="alert">{error}</p>}
      <div className="reels-publish-card">
        <div className="reels-idea-header">
          <h3><label htmlFor="reels-caption">Caption &amp; teglar</label></h3>
          <button type="button" className="studio-btn studio-btn--sm" disabled={!publishCaption.trim()}
            onClick={() => void copy('caption', publishCaption)}>
            {copied === 'caption' ? <Check size={14} /> : <Copy size={14} />}
            {copied === 'caption' ? 'Nusxalandi' : 'Nusxalash'}
          </button>
        </div>
        <textarea lang={language} id="reels-caption" rows={4} maxLength={2200} value={publishCaption}
          disabled={busy === 'publish'} placeholder="Instagram uchun izoh va teglarni yozing…"
          onChange={event => setPublishCaption(event.target.value)} />
        <small>{publishCaption.length} / 2200</small>
        {publishResult ? <>
          <p className="panel-note" data-tone={publishResult.status === 'PUBLISHED' ? 'success' : undefined} role="status">
            {publishResult.status === 'PUBLISHED' ? 'Reel joylandi'
              : publishResult.status === 'FAILED' ? 'Instagram nashri bajarilmadi.'
              : 'Instagram holati hali tasdiqlanmadi (Zernio).'}
          </p>
          <div className="studio-btn-row">
            {publishResult.permalink && <a className="studio-btn" href={publishResult.permalink}
              target="_blank" rel="noreferrer">Instagram’da ko‘rish</a>}
            {publishResult.externalId && (publishResult.status === 'UNCERTAIN' ||
              (publishResult.status === 'PUBLISHED' && !publishResult.permalink)) && <button
                type="button" className="studio-btn" disabled={!!busy}
                onClick={() => void run('publish', async () => {
                  const result = await apiRequest<PublishResult>(
                    `/api/video/reels/publish-status/${encodeURIComponent(publishResult.externalId!)}`, 'GET', 100_000,
                  );
                  updatePublishResult({ ...result, filename: reel!.filename });
                })}>Holatni tekshirish</button>}
          </div>
        </> : <button type="button" className="studio-btn studio-btn--primary reels-montage-cta"
          disabled={!!busy || !publishCaption.trim() || !reel?.coverReady}
          onClick={() => {
            if (!reel) return;
            void run('publish', async () => {
              const result = await apiRequest<PublishResult>('/api/video/reels/publish', 'POST', 180_000, {
                filename: reel.filename, caption: publishCaption.trim(),
              });
              updatePublishResult(result);
            });
          }}>
          {busy === 'publish' && <Loader2 size={15} className="reels-spin" aria-hidden="true" />}
          Instagram’ga joylash
        </button>}
        {error && errorScope === 'publish' && <p className="panel-note" data-tone="danger" role="alert">{error}</p>}
      </div>
      </form>
      <aside className="reels-card reels-sticky-preview" aria-label="Video va muqova">
        <div className="reels-preview-pair">
          <div>
            <h3>Video</h3>
            {reel ? <video key={reel.filename} className="reels-preview" controls playsInline preload="metadata"
              aria-label="Tayyor Reel" src={`/api/video/reels/${reel.filename}?inline=1`} />
              : <div className="reels-preview-placeholder">Montajdan so‘ng</div>}
          </div>
          <div>
            <h3>Muqova</h3>
            {reel?.coverReady ? <img className="reels-preview" alt="Reel muqovasi" width={216} height={384}
              src={`/api/video/reels/${reel.filename}/cover?v=${coverVersion}`} />
              : <div className="reels-preview-placeholder">9:16</div>}
          </div>
        </div>
        {!reel?.coverReady && <small>Reels yig‘ilganda muqova avtomatik yaratiladi; xohlasangiz JPG/PNG bilan almashtiring.</small>}
        {reel && <>
          <div className="studio-btn-row reels-cover-actions">
            <button type="button" className="studio-btn studio-btn--sm" disabled={!!busy || !!publishResult}
              onClick={() => createCover('auto')}>Avto kadr</button>
            <button type="button" className="studio-btn studio-btn--sm" disabled={!!busy || !!publishResult}
              onClick={() => createCover('flux')}>FLUX.1 AI cover</button>
            {!publishResult && <label className="studio-btn studio-btn--sm reels-cover-upload">
              Yuklash
              <input type="file" accept="image/jpeg,image/png" aria-label="Muqova yuklash" disabled={!!busy}
                key={`${reel.filename}-cover-${coverVersion}`}
                onChange={event => {
                  const file = event.currentTarget.files?.[0];
                  event.currentTarget.value = '';
                  if (!file) return;
                  void run('publish', async () => {
                    const form = new FormData();
                    form.set('cover', file);
                    await apiRequest(`/api/video/reels/${reel.filename}/cover`, 'POST', 30_000, form);
                    setReel({ ...reel, coverReady: true });
                    setCoverVersion(version => version + 1);
                  });
                }} />
            </label>}
          </div>
          <a className="studio-btn" href={`/api/video/reels/${reel.filename}`} download>MP4 yuklab olish</a>
        </>}
      </aside>
      </div>
    </section>
    </>}
  </section>;
}
