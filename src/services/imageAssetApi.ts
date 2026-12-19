import { apiRequest } from './apiClient';

export const assetKinds = {
  GENERATED: 'AI rasmi',
  UPLOAD: 'Yuklangan rasm',
  SOURCE: 'Manba rasmi',
  RENDERED: 'Lokal grafik',
};

export interface DraftImageAsset {
  id: string;
  draftId: string;
  kind: keyof typeof assetKinds;
  status: 'RUNNING' | 'READY' | 'BLOCKED' | 'FAILED' | 'INTERRUPTED';
  mimeType?: string | null;
  detail: string | null;
  provider: string | null;
  model: string | null;
  prompt: string | null;
  sourceUrl: string | null;
  visualRevision: number | null;
  appliedRevision: number | null;
  createdAt: string;
}

export interface DraftImages {
  draftId: string;
  revision: number;
  activeImageId: string | null;
  assets: DraftImageAsset[];
  width: number;
  height: number;
  generationAvailable: boolean;
  generationBlocker: string | null;
}

interface ImageInput {
  requestId: string;
  expectedRevision: number;
  watermark?: string;
  watermarkPosition?: string;
}

const pathFor = (draftId: string) => `/api/content/drafts/${encodeURIComponent(draftId)}/assets`;

export interface RealMediaCandidate {
  url: string;
  previewUrl: string;
  mediaType: 'video' | 'photo';
  sourceBadge: 'Yangilik videosi' | 'Maqola rasmi' | 'Wikimedia' | 'Openverse' | 'Pexels';
  title?: string;
  width?: number;
  height?: number;
}

export type ImagePolishMode = 'clean' | 'editorial';

export const imageAssetApi = {
  inspect: (draftId: string, signal?: AbortSignal) => apiRequest<DraftImages>(pathFor(draftId), 'GET', 15000, undefined, 'json', signal),
  prepare: (draftId: string, input: ImageInput & { kind: 'GENERATED' | 'SOURCE' | 'RENDERED'; sourceUrl?: string; rightsConfirmed?: boolean }) =>
    apiRequest<DraftImageAsset>(pathFor(draftId), 'POST', 180000, input),
  searchRealMedia: (input: { query?: string; sourceUrls?: string[]; mediaType?: 'all' | 'photo' | 'video' }) =>
    apiRequest<RealMediaCandidate[]>('/api/creative/real-media/search', 'POST', 30000, input),
  attachRealMedia: (draftId: string, input: { url: string; mediaType: 'video' | 'photo'; sourceLabel?: string }) =>
    apiRequest<DraftImageAsset & { mediaType: 'video' | 'photo'; videoUrl?: string }>(
      `/api/creative/drafts/${encodeURIComponent(draftId)}/attach-media`,
      'POST',
      45000,
      input,
    ),
  uploadMedia: (draftId: string, file: File) => {
    const form = new FormData();
    form.set('file', file);
    return apiRequest<DraftImageAsset & { mediaType: 'video' | 'photo'; videoUrl?: string }>(
      `/api/creative/drafts/${encodeURIComponent(draftId)}/upload-media`,
      'POST',
      60000,
      form,
    );
  },
  polishPhoto: (
    draftId: string,
    input: { mode: ImagePolishMode; headline?: string; aspect?: '4:5' | '1:1' },
  ) =>
    apiRequest<DraftImageAsset & { mode: ImagePolishMode; mediaType: 'photo' }>(
      `/api/creative/drafts/${encodeURIComponent(draftId)}/polish`,
      'POST',
      30000,
      input,
    ),
  upload: (draftId: string, image: File, input: ImageInput) => {
    const form = new FormData();
    form.set('image', image);
    for (const [key, value] of Object.entries(input)) {
      if (value !== undefined) form.set(key, String(value));
    }
    return apiRequest<DraftImageAsset>(pathFor(draftId) + '/upload', 'POST', 30000, form);
  },
  image: (draftId: string, assetId: string, signal?: AbortSignal) =>
    apiRequest<Blob>(`${pathFor(draftId)}/${encodeURIComponent(assetId)}/image`, 'GET', 30000, undefined, 'blob', signal),
};
