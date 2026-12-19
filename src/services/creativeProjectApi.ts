import { apiRequest } from './apiClient';

export type Cue = { start: number; end: number; text: string; speaker?: string };
export type Slide = { title: string; subtitle: string; layout: string; imageId: string | null; labels?: string[]; chart?: { label: string; value: number }[]; sourceUrl?: string | null };
export type CarouselSpec = { theme: string; format: string; slides: Slide[] };
export type VideoSpec = {
  cuts: { start: number; end: number; imageId?: string | null }[];
  format: string; fit: string; audio: string; voiceover: string;
  transition?: string; textOverlay?: string; onScreen?: Cue[];
  subtitles: string; captionStyle: string; watermark: string; notes: string;
  transcript: Cue[]; translation: Cue[];
};
export type ProjectKind = 'carousel' | 'video';
export type Stage = 'render' | 'carousel' | 'highlights' | 'translation' | 'storyboard' | 'transcribe';
export type Candidate = { start: number; end: number; topic: string; reason: string; hook: string; editing: string; translation: string; excerpts: Cue[]; coldOpen?: { start: number; end: number } };
export interface Project {
  id: string; title: string; kind: ProjectKind; brandId: string; draftId: string | null; platform: string;
  language: string; revision: number; archived: boolean; evidence: string[];
  source?: { duration: number; width: number; height: number; audioTracks: number; filename?: string; originalName?: string; rights?: string; reference?: string };
}
interface Task {
  id: string; key: string; status: string; detail: string | null;
  artifact?: { files?: string[]; spec?: CarouselSpec; candidates?: Candidate[]; translation?: Cue[]; transcript?: Cue[]; onScreen?: Cue[]; notes?: string; narration?: string };
}
export interface ProjectDetail extends Project {
  versions: [{ number: number; spec: CarouselSpec | VideoSpec; createdAt: string }, ...{ number: number; createdAt: string }[]];
  workflows: { id: string; intelligence: { revision: number; stage: Stage }; tasks: Task[] }[];
}
export type Brand = { id: string; name: string };
const base = '/api/studio/projects';

export const creativeProjects = {
  list: (archived: boolean) => apiRequest<Project[]>(base + '?archived=' + archived),
  brands: () => apiRequest<Brand[]>('/api/editorial/brands'),
  capabilities: () => apiRequest<{ ffmpeg: boolean; ffprobe: boolean; scheduler: boolean; aiVideo: boolean; tts: boolean; whisper: boolean; cloudTranscribe: boolean }>(base + '/capabilities'),
  get: (id: string) => apiRequest<ProjectDetail>(base + '/' + id),
  create: (body: unknown, upload = false) => apiRequest<Project>(base + (upload ? '/upload' : ''), 'POST', 180000, body),
  replaceSource: (id: string, body: unknown, upload: boolean) =>
    apiRequest(base + '/' + id + '/source' + (upload ? '/upload' : ''), 'POST', 180000, body),
  edit: (id: string, body: unknown) => apiRequest(base + '/' + id, 'PATCH', 30000, body),
  remove: (id: string) => apiRequest<{ deleted: boolean; cleanupComplete: boolean }>(base + '/' + id, 'DELETE'),
  archive: (id: string, archived: boolean) => apiRequest(base + '/' + id + '/archive', 'POST', 30000, { archived }),
  queue: (
    id: string,
    stage: Stage,
    slide: number | null,
    offset: number,
    transcriptionMode: 'local' | 'google' = 'local',
    cloudApproved = false,
  ) => apiRequest(
    base + '/' + id + '/workflows',
    'POST',
    30000,
    {
      requestId: crypto.randomUUID(),
      stage,
      slide,
      offset,
      transcriptionMode,
      cloudApproved,
    },
  ),
  voiceover: (id: string, revision: number, text: string) =>
    apiRequest<{
      filename: string;
      model: string;
      cached: boolean;
      duration: number;
    }>(
      base + '/' + id + '/voiceover',
      'POST',
      180000,
      { revision, text, cloudApproved: true },
    ),
  cancel: (id: string) => apiRequest('/api/atlas/workflow-tasks/' + id + '/cancel', 'POST'),
  mediaAccess: (id: string) => apiRequest(base + '/' + id + '/media-access', 'POST'),
  mediaUrl: (id: string, path: string) => base + '/' + id + '/' + path,
  media: (id: string, path: string) => apiRequest<Blob>(base + '/' + id + '/' + path, 'GET', 180000, undefined, 'blob'),
};
