import { taskMessage, taskStatus } from '../../components/common/taskFeedback';
import { useEffect, useRef, useState } from 'react';
import { Check, Film, Image as ImageIcon, ImagePlus, Search, Sparkles } from 'lucide-react';
import { Link } from 'react-router-dom';
import { contentApi, type ContentDraft } from '../../services/contentApi';
import {
  assetKinds,
  imageAssetApi,
  type DraftImageAsset,
  type DraftImages,
  type ImagePolishMode,
  type RealMediaCandidate,
} from '../../services/imageAssetApi';
import { visualBriefApi, type CreativeState } from '../../services/visualBriefApi';

export function ImageAssetPanel({
  draft,
  initiallyOpen,
  onSaved,
}: {
  draft: ContentDraft;
  initiallyOpen: boolean;
  onSaved: (draft: ContentDraft) => void;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <details
      className="visual-brief-panel"
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>Rasmlar va real media</summary>
      {open && <ImageAssets draft={draft} onSaved={onSaved} />}
    </details>
  );
}

function ImageAssets({
  draft,
  onSaved,
}: {
  draft: ContentDraft;
  onSaved: (draft: ContentDraft) => void;
}) {
  const [images, setImages] = useState<DraftImages>();
  const [creative, setCreative] = useState<CreativeState>();
  const [busy, setBusy] = useState(false);
  const [polishing, setPolishing] = useState(false);
  const [searching, setSearching] = useState(false);
  const [attachingUrl, setAttachingUrl] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [file, setFile] = useState<File>();
  const [realQuery, setRealQuery] = useState(draft.topic);
  const [candidates, setCandidates] = useState<RealMediaCandidate[] | null>(null);
  const [watermark, setWatermark] = useState('');
  const [position, setPosition] = useState('bottom-right');
  const [preview, setPreview] = useState<string>();
  const [refresh, setRefresh] = useState(0);
  const uploadInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function load() {
      try {
        const [state, brief] = await Promise.all([
          imageAssetApi.inspect(draft.id, controller.signal),
          visualBriefApi.inspect(draft.id, controller.signal),
        ]);
        if (controller.signal.aborted) return;
        setImages(state);
        setCreative(brief);
        if (state.assets.some((asset) => asset.status === 'RUNNING')) {
          timer = setTimeout(() => void load(), 5000);
        }
      } catch {
        if (!controller.signal.aborted) setError('Media yuklanmadi. Ulanishni tekshiring.');
      }
    }
    void load();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [draft.id, draft.revision, refresh]);

  async function searchReal() {
    setSearching(true);
    setError('');
    setNotice('');
    try {
      const found = await imageAssetApi.searchRealMedia({
        query: realQuery.trim() || draft.topic,
        sourceUrls: draft.sourceUrls ?? [],
        mediaType: 'all',
      });
      setCandidates(found);
      if (!found.length) {
        setNotice('Real media topilmadi. Boshqa kalit so‘z bilan qidiring yoki o‘z faylingizni yuklang.');
      }
    } catch {
      setError('Real media qidiruvida xatolik yuz berdi.');
    } finally {
      setSearching(false);
    }
  }

  async function attachCandidate(item: RealMediaCandidate) {
    setAttachingUrl(item.url);
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await imageAssetApi.attachRealMedia(draft.id, {
        url: item.url,
        mediaType: item.mediaType,
        sourceLabel: item.sourceBadge,
      });
      setNotice(`${item.sourceBadge} (${item.mediaType === 'video' ? 'video' : 'rasm'}) biriktirildi.`);
      onSaved(await contentApi.get(draft.id));
      setRefresh((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Real media biriktirib bo‘lmadi.');
    } finally {
      setAttachingUrl('');
      setBusy(false);
    }
  }

  async function uploadLocalMedia() {
    if (!file || busy) return;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const res = await imageAssetApi.uploadMedia(draft.id, file);
      setNotice(`Yuklangan ${res.mediaType === 'video' ? 'video' : 'rasm'} biriktirildi.`);
      onSaved(await contentApi.get(draft.id));
      setFile(undefined);
      if (uploadInput.current) uploadInput.current.value = '';
      setRefresh((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Faylni yuklab bo‘lmadi.');
    } finally {
      setBusy(false);
    }
  }

  async function switchPolishMode(mode: ImagePolishMode) {
    if (busy || polishing) return;
    setPolishing(true);
    setError('');
    setNotice('');
    try {
      await imageAssetApi.polishPhoto(draft.id, { mode });
      onSaved(await contentApi.get(draft.id));
      setNotice(mode === 'editorial' ? 'Jurnal kartasi qo‘llandi.' : 'Toza kadr qo‘llandi.');
      setRefresh((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Rasm uslubini o‘zgartirib bo‘lmadi.');
    } finally {
      setPolishing(false);
    }
  }

  async function prepare(kind: 'GENERATED' | 'RENDERED') {
    if (!images || busy) return;
    setBusy(true);
    setNotice('');
    setError('');
    const options = {
      requestId: crypto.randomUUID(),
      expectedRevision: images.revision,
      watermark: watermark.trim() || undefined,
      watermarkPosition: position,
    };
    try {
      const asset = await imageAssetApi.prepare(draft.id, { ...options, kind });
      if (asset?.status === 'READY') {
        setNotice(`${assetKinds[asset.kind]} qoralamaga biriktirildi.`);
        onSaved(await contentApi.get(draft.id));
      } else if (asset) {
        setError(asset.detail ?? 'Rasm tayyorlanmoqda.');
      }
    } catch {
      setError('Rasm tayyorlanmadi. Qayta urinishdan oldin rasm tarixini yangilang.');
    } finally {
      setBusy(false);
      setRefresh((value) => value + 1);
    }
  }

  const readyBrief = creative?.briefStatus === 'READY';
  const generationRunning = images?.assets.some(
    (asset) => asset.kind === 'GENERATED' && asset.status === 'RUNNING',
  );
  const activeAsset = images?.assets.find((a) => a.id === images.activeImageId && a.status === 'READY');
  const activeIsVideo =
    activeAsset?.provider === 'real-video' ||
    activeAsset?.mimeType === 'video/mp4' ||
    Boolean(activeAsset?.detail?.startsWith('Real video'));
  const activePolishMode: ImagePolishMode =
    activeAsset?.provider === 'real-photo-editorial' ||
    Boolean(activeAsset?.detail?.includes('Jurnal kartasi'))
      ? 'editorial'
      : 'clean';

  return (
    <section className="panel-body" aria-label="Real media va rasm tayyorlash">
      {images && (
        <div className="panel-meta-row">
          <span className="media-pill">O‘lcham: {images.width} × {images.height} px</span>
          <span className="media-pill">
            {images.assets.length ? `${images.assets.length} ta media` : 'Hali media yo‘q'}
          </span>
        </div>
      )}

      {/* Active Live Video / Photo Preview */}
      {activeAsset && (
        <div className="rm-active-preview">
          {activeIsVideo ? (
            <video
              controls
              playsInline
              className="rm-video-player"
              src={`/api/creative/drafts/${encodeURIComponent(draft.id)}/video?r=${draft.revision}`}
            />
          ) : (
            <AssetPreview asset={activeAsset} />
          )}
          {!activeIsVideo && (
            <div className="rm-polish-seg" role="group" aria-label="Rasm uslubi">
              <button
                type="button"
                className={`rm-polish-btn ${activePolishMode === 'clean' ? 'is-active' : ''}`}
                disabled={busy || polishing}
                aria-pressed={activePolishMode === 'clean'}
                onClick={() => void switchPolishMode('clean')}
              >
                Toza kadr
              </button>
              <button
                type="button"
                className={`rm-polish-btn ${activePolishMode === 'editorial' ? 'is-active' : ''}`}
                disabled={busy || polishing}
                aria-pressed={activePolishMode === 'editorial'}
                onClick={() => void switchPolishMode('editorial')}
              >
                {polishing ? 'Tayyorlanmoqda…' : 'Jurnal kartasi'}
              </button>
            </div>
          )}
          <small className="rm-active-caption">
            Faol media: {activeAsset.detail ?? assetKinds[activeAsset.kind]}
          </small>
        </div>
      )}

      {notice && (
        <p className="panel-note" data-tone="success" role="status">
          {notice}
        </p>
      )}
      {error && (
        <p className="panel-note" data-tone="danger" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="studio-btn studio-btn--sm"
            onClick={() => {
              setError('');
              setRefresh((value) => value + 1);
            }}
          >
            Yangilash
          </button>
        </p>
      )}

      {/* PRIMARY: Real-Media-First Search & Picker */}
      <div className="studio-subcard rm-search-card">
        <span className="studio-subcard-title">1. Real rasm / video topish (tavsiya etiladi)</span>
        <div className="rm-search-row">
          <input
            type="text"
            className="rm-query-input"
            value={realQuery}
            disabled={searching || busy}
            placeholder="Mavzu, shaxs yoki brend nomi..."
            aria-label="Real media qidiruv so‘zi"
            onChange={(event) => setRealQuery(event.target.value)}
          />
          <button
            type="button"
            className="studio-btn studio-btn--primary"
            disabled={searching || busy}
            onClick={() => void searchReal()}
          >
            <Search size={14} aria-hidden="true" />
            {searching ? 'Qidirilmoqda…' : 'Real rasm / video topish'}
          </button>
        </div>

        {candidates && candidates.length > 0 && (
          <div className="rm-picker-grid">
            {candidates.map((item) => {
              const isAttaching = attachingUrl === item.url;
              return (
                <article key={item.url} className="rm-candidate-card">
                  <div className="rm-thumb-wrap">
                    {item.mediaType === 'video' ? (
                      <video
                        src={item.previewUrl}
                        muted
                        playsInline
                        preload="metadata"
                        className="rm-thumb"
                      />
                    ) : (
                      <img src={item.previewUrl} alt={item.title ?? item.sourceBadge} className="rm-thumb" />
                    )}
                    <span className={`rm-type-badge rm-type-badge--${item.mediaType}`}>
                      {item.mediaType === 'video' ? <Film size={11} /> : <ImageIcon size={11} />}
                      {item.mediaType === 'video' ? 'Video' : 'Rasm'}
                    </span>
                    <span className="rm-source-badge">{item.sourceBadge}</span>
                  </div>
                  <button
                    type="button"
                    className="studio-btn studio-btn--sm rm-attach-btn"
                    disabled={busy}
                    onClick={() => void attachCandidate(item)}
                  >
                    <Check size={12} aria-hidden="true" />
                    {isAttaching ? 'Yuklanmoqda…' : 'Biriktirish'}
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Local Photo / Video Upload */}
      <div className="studio-subcard">
        <span className="studio-subcard-title">2. O‘z rasm yoki videongizni yuklash</span>
        <div className="media-upload-row">
          <input
            ref={uploadInput}
            hidden
            type="file"
            accept="image/png,image/jpeg,image/webp,video/mp4"
            disabled={busy}
            onChange={(event) => setFile(event.target.files?.[0])}
          />
          <button
            type="button"
            className="media-file-picker"
            disabled={busy}
            onClick={() => uploadInput.current?.click()}
          >
            <ImagePlus size={18} aria-hidden="true" />
            <span>
              Rasm yoki MP4 video tanlash
              <small>PNG / JPG / WebP (≤10MB) yoki MP4 (≤45MB)</small>
            </span>
          </button>
          <button
            type="button"
            className="studio-btn"
            disabled={busy || !file}
            onClick={() => void uploadLocalMedia()}
          >
            Yuklash
          </button>
        </div>
        {file?.name && (
          <span className="media-file-name" role="status">
            {file.name}
          </span>
        )}
      </div>

      {/* SECONDARY: Rare AI FLUX.1 Fallback & Local Graphic */}
      <div className="studio-subcard">
        <span className="studio-subcard-title">3. Zaxira variant (AI rasm / Lokal grafik)</span>
        <div className="media-watermark-grid">
          <label className="studio-field">
            Belgi matni
            <input
              value={watermark}
              maxLength={32}
              disabled={busy || !images}
              placeholder="Masalan: @kanalingiz"
              onChange={(event) => setWatermark(event.target.value)}
            />
          </label>
          <label className="studio-field">
            Joylashuv
            <select
              value={position}
              disabled={busy || !images}
              onChange={(event) => setPosition(event.target.value)}
            >
              <option value="bottom-right">Pastki o‘ng</option>
              <option value="bottom-left">Pastki chap</option>
              <option value="top-right">Yuqori o‘ng</option>
              <option value="top-left">Yuqori chap</option>
            </select>
          </label>
        </div>
        <div className="studio-btn-row" style={{ marginTop: 10 }}>
          <button
            type="button"
            className="studio-btn"
            disabled={busy || !readyBrief || !images?.generationAvailable || generationRunning}
            onClick={() => void prepare('GENERATED')}
          >
            <Sparkles size={13} aria-hidden="true" />
            AI rasm yaratish
          </button>
          <button
            type="button"
            className="studio-btn"
            disabled={busy || !images}
            onClick={() => void prepare('RENDERED')}
          >
            Lokal grafik
          </button>
          <Link className="studio-btn" to={`/studio?draft=${encodeURIComponent(draft.id)}&creative=1`}>
            Promptni tahrirlash
          </Link>
        </div>
      </div>

      {!!images?.assets.length && (
        <ul className="media-asset-list">
          {images.assets.map((asset) => (
            <li className="media-asset-item" key={asset.id}>
              <div className="media-asset-head">
                <div className="media-asset-title">
                  <strong>{assetKinds[asset.kind]}</strong>
                  <span className="media-pill">{taskStatus(asset.status)}</span>
                  {asset.id === images.activeImageId && (
                    <span className="media-pill" data-tone="success">
                      Faol
                    </span>
                  )}
                </div>
                {asset.status === 'READY' && asset.mimeType !== 'video/mp4' && (
                  <button
                    type="button"
                    className="studio-btn studio-btn--sm"
                    onClick={() => setPreview(preview === asset.id ? undefined : asset.id)}
                  >
                    {preview === asset.id ? 'Yopish' : 'Ko‘rish'}
                  </button>
                )}
              </div>
              {asset.detail && <p className="panel-note">{taskMessage(asset.detail)}</p>}
              {preview === asset.id && <AssetPreview asset={asset} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function AssetPreview({ asset }: { asset: DraftImageAsset }) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let preview = '';
    imageAssetApi
      .image(asset.draftId, asset.id, controller.signal)
      .then((blob) => {
        if (controller.signal.aborted) return;
        preview = URL.createObjectURL(blob);
        setUrl(preview);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      controller.abort();
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [asset.draftId, asset.id]);
  return url ? (
    <img className="media-asset-preview" src={url} alt={assetKinds[asset.kind]} />
  ) : (
    <p className="panel-note">{failed ? 'Ko‘rinish yuklanmadi.' : 'Ko‘rinish yuklanmoqda…'}</p>
  );
}
