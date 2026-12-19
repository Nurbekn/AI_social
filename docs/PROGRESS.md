# AI OS V2 — Progress

## Pixabay Real-Video Auto-Reel + Full FFmpeg Editing + Scheduled Auto-Publish — 2026-12-19

- **Pixabay HD Video Search & 3-Clip Deduplication (`backend/src/creative/real-media.service.ts`)**: Added `extractStockVideoQuery()`, `searchPixabayVideos()`, and `fetchDistinctPixabayClips()` to fetch 3 strictly distinct HD MP4 clips from Pixabay Video API (never reusing a clip ID across scenes).
- **1-Click Pixabay Auto-Reel (`backend/src/video/video.service.ts`, `video.controller.ts`)**: Added `VideoService.autoAssembleFromPixabay()` and `POST /api/video/reels/auto-pixabay` generating a 3-clip (24s) `FlowPromptsService` plan, downloading 3 distinct Pixabay HD MP4s, generating EN ElevenLabs premade voiceover (when `language === 'en'` and `ELEVENLABS_API_KEY` is set) or clean music-driven kinetic-text Reel (`uz`/no-TTS), running the full `finish.ts` FFmpeg pipeline (9:16 1080×1920, CapCut transitions, video effects, ducked trend music, dynamic `@handle` watermark, auto-cover JPEG), and cleaning up temp downloads in `finally`.
- **Automatic Daily Instagram Pixabay Reel Publish (`backend/src/video/instagram-daily.service.ts`, `video.controller.ts`)**: Added persisted `autoPublishPixabayReel` (default ON) + `autoReelLanguage` (`en` | `uz`, default `en`) settings via `GET /api/video/reels/daily-status` & `PATCH /api/video/reels/daily-settings`. At 20:00 `Asia/Tashkent` (if no Reel published today and `PIXABAY_API_KEY` is set), automatically runs `autoAssembleFromPixabay()`, publishes via Zernio with auto-cover, sends a Telegram DM with the live Reel link, and falls back to the static image post only if Pixabay/FFmpeg fails.
- **Reels Studio UI (`src/features/studio/ReelsStudio.tsx`, `InstagramDailyPlan.tsx`, `studio.css`)**: Added **`🎬 Pixabay Avto-Reel (1 klik · 0 kredit)`** button loading the finished edited Reel + auto-cover straight into the preview player, plus **`Avto-Reel rejimi (Pixabay)`** ON/OFF toggle and **`🇺🇸 EN (ovozli)` | `🇺🇿 UZ (musiqa+matn)`** language pills in `Bugungi Instagram rejasi`.
- **Verification**: Added unit tests in `real-media.service.spec.ts` and `instagram-daily.service.spec.ts`, updated `docs/REELS_SPEC.md`, and verified full backend Jest suite (**51/51 suites, 286/286 tests passed**), backend build, frontend build, ESLint on modified files, and `git diff --check`. Skipped `test:postgres` (cluster unavailable in confined snap shell) and live Pixabay/ElevenLabs/Zernio calls.

## Variant A: Automatic Pro-Edit Pipeline for Real Photos + 35mm Editorial FLUX.1 Fallback — 2026-12-19

- **Sharp Pro-Edit Pipeline (`backend/src/creative/image-polish.service.ts`, `real-media.service.ts`, `creative.controller.ts`, `creative.module.ts`)**:
  - Added `ImagePolishService` & `polishPhotoBuffer()` with smart attention-weighted 4:5 (`1080×1350`, or optional 1:1 `1080×1080`) crop, Lightroom-style cinematic grading (subtle contrast, clarity sharpen, +7% saturation, soft dark vignette), and two modes: `'clean'` (`Toza kadr` — pure graded photo) and `'editorial'` (`Jurnal kartasi` — smooth bottom dark scrim, HTML-stripped 1–2 line bold white headline, accent bar, and optional top-left semi-transparent `@handle` pill).
  - Automatically runs `'clean'` Pro-Edit on every real photo attached via `RealMediaService` (preserving the raw original buffer in `backend/data/draft-originals/<id>.bin`) and exposed `POST /api/creative/drafts/:id/polish` (`{ mode: 'clean' | 'editorial', headline?: string }`) for instant `<1s` switching without re-downloading.
- **35mm Documentary Photojournalism FLUX.1 Fallback (`backend/src/orchestration/visual-brief.service.ts`, `backend/src/creative/draft-image.service.ts`)**:
  - Added `PHOTOJOURNALISM_STYLE_RULES` and `buildPhotojournalismBriefCriteria()` in `visual-brief.service.ts`, and updated `buildPhotorealisticFallbackPrompt()` + `prepare()` in `draft-image.service.ts` to generate authentic 35mm/50mm f/1.8 documentary photojournalism prompts (Reuters / The Verge / Bloomberg look, natural lighting, subtle film grain, concrete single physical subject matching topic & Brand DNA) while strictly banning neon glow, cyberpunk, holograms, floating icons, 3D CGI, text/letters/logos, crowd faces, and gray SVG text-box cards.
- **Studio UI Toggle (`src/services/imageAssetApi.ts`, `src/features/content/ContentWorkspace.tsx`, `src/features/content/ImageAssetPanel.tsx`, `src/features/studio/studio.css`)**:
  - Added a 1-click segmented **`Toza kadr` | `Jurnal kartasi`** toggle right under the draft photo preview and Telegram bubble preview, wired to `POST /api/creative/drafts/:id/polish` with instant preview refresh.
- **Verification**:
  - Added unit tests in `backend/src/creative/image-polish.service.spec.ts` and `backend/src/creative/visual-brief.spec.ts`.
  - Backend Jest unit tests (`jest --runInBand`): **51 passed / 51 suites, 284 passed / 284 tests, 0 skipped**.
  - Backend build (`nest build`) & Frontend build (`tsc -b && vite build`): **passed**.
  - ESLint on modified backend & frontend files: **0 errors** (pre-existing 2 errors remain in untouched `ContentWorkspace.tsx:448` and `ReelsStudio.tsx:255`).
  - `git diff --check`: **passed**.
  - Skipped: `test:postgres` (PostgreSQL cluster unavailable in confined snap shell) and live FLUX.1/Telegram calls.

## Smart entity extraction, Openverse/Wikipedia search, FLUX.1-only fallback & guaranteed `@handle` footer — 2026-12-19

- **Smart Entity Extraction & Openverse/Wikipedia/Commons search (`backend/src/creative/real-media.service.ts`)**: Added `stripHtmlTags()` and `extractSearchEntities()` so HTML tags (`<b>`, `<i>`, `<code>`, `<tg-spoiler>`) are stripped and concrete proper nouns / tech/person/club entities (e.g. `GitHub Copilot`, `NVIDIA`, `Gianluigi Donnarumma`, `OpenAI`) are extracted instead of querying raw generic Uzbek sentences (falling back to English core noun phrases). Upgraded `searchRealMedia()` to search in strict order: (a) `sourceUrls` `og:video`/`og:image`, (b) Wikipedia REST summary + PageImages API, (c) Wikimedia Commons high-res search, (d) Openverse public API (filtering SVGs and `<500×300` thumbnails), (e) optional Pexels.
- **Banned gray local SVG text-card fallback in `real_first` & stripped HTML (`backend/src/creative/draft-image.service.ts`)**: Updated `prepareRealFirst()` to pass `[draft.topic, draft.text]` to real-media search, generate an HTML-free photorealistic `customPrompt` via `buildPhotorealisticFallbackPrompt()`, and pass `disableLocalFallback: true` to `prepare()` so `real_first` always prefers Cloudflare FLUX.1 and never falls back to the gray local SVG card. Stripped HTML tags in `fitFluxPrompt()`, `graphicSubtitle()`, and `renderLocal()`.
- **Guaranteed dynamic `📲 @<username>` Telegram footer (`backend/src/publishing/telegram.service.ts`, `publication-media.service.ts`, `publishing.service.ts`)**: Added positive-only `chatUsernameCache` in `TelegramService` (`getChatUsername` + `status`), stopped negative-caching `null` in `PublicationMediaService.chatHandleCache`, passed `intent.targetId` from `PublishingService.publish()` into `PublicationMediaService.prepare()` (with `TELEGRAM_CHANNEL_ID` env fallback), and added a belt-and-suspenders guard in `PublishingService.publish()` using `telegram.status().channelUsername` before `sendPhoto`/`sendVideo`/`sendAlbum`/`sendMessage`.
- **Verification**:
  - Backend Jest unit tests (`jest --runInBand`): **50 passed / 50 suites, 280 passed / 280 tests, 0 skipped** (including new tests in `real-media.service.spec.ts` and `publication-media.service.spec.ts`).
  - Backend build (`nest build`) & Frontend build (`tsc -b && vite build`): **passed**.
  - ESLint on modified backend files (non-prettier): **0 errors**; root `eslint .` reported **2 pre-existing errors** in untouched frontend files (`ContentWorkspace.tsx:448`, `ReelsStudio.tsx:255`).
  - `git diff --check`: **passed**.
  - Skipped: `test:postgres` (PostgreSQL cluster not accessible in confined snap shell) and live Telegram/Openverse/FLUX.1 API calls.

## Scheduled Telegram auto-media, cached `getChat` `@handle` footer & Rejada slot pinning — 2026-12-19

- **Auto `real_first` media before scheduled Telegram publish (`scheduled-publication.service.ts`, `scheduled-publication.service.spec.ts`)**: `ScheduledPublicationService.tick()` now honors owner-pinned slot drafts first, and before publishing any Telegram draft without media (and without `publishingTextOnly: true`), runs `DraftImageService.prepareRealFirst()` and refreshes the draft revision before `publishTelegram()`.
- **Reliable dynamic `@handle` footer (`publication-media.service.ts`, `publication-media.service.spec.ts`)**: Added cached `TelegramService.getChatUsername(chatId)` fallback in `PublicationMediaService.resolveTelegramHandle()` so numeric Telegram targets (`-100...`) always resolve and append `📲 @<username>` (e.g. `📲 @tech_tunez`).
- **Exact upcoming drafts & slot swapping on Rejada (`office.service.ts`, `office.controller.ts`, `planner.types.ts`, `plannerApi.ts`, `ScheduledPosts.tsx`)**: Added `PATCH /api/office/slots/:slotId/draft` (`pinSlotDraft`), previewed exact upcoming draft titles + media badges (`Rasm tayyor` / `Avto-media qo‘shiladi` / `Faqat matn`) in `OfficeService.planner()`, and added a **`Draftni almashtirish`** selector on upcoming Rejada slots.
- **Verification**: Added unit tests in `scheduled-publication.service.spec.ts` and `publication-media.service.spec.ts`, updated `docs/TELEGRAM_SPEC.md`, and passed `git diff --check` (`node`/`npm` unavailable inside confined snap shell).

## Strict Real-Media-First Engine (Video -> Photo -> Rare AI Fallback) — 2026-12-19

- **Backend Real-Media-First Engine (`real-media.service.ts`, `creative.controller.ts`, `creative.module.ts`, `draft-image.service.ts`, `publication-media.service.ts`)**:
  - Added `RealMediaService` searching in strict priority order: Priority 1 (`Yangilik videosi`: `og:video` / `twitter:player:stream` / direct MP4 ≤45 MB) → Priority 2 (`Maqola rasmi`: high-res `og:image` / `twitter:image` / article `<img>`, skipping favicons/SVGs/<400px) → Priority 3 (`Wikimedia` / optional `Pexels` real photos & portrait videos).
  - Exposed `POST /api/creative/real-media/search`, `POST /api/creative/drafts/:id/attach-media`, `POST /api/creative/drafts/:id/upload-media` (PNG/JPG/WebP ≤10 MB or MP4 ≤45 MB), and `GET /api/creative/drafts/:id/video`.
  - Added `DraftImageService.prepareRealFirst()` falling back to FLUX.1 only when zero valid real media exist, and wired attached real MP4 draft videos into `PublicationMediaService.prepare()` for Telegram `sendVideo` with HTML-safe ≤1024-char caption + dynamic brand `@handle` footer.
- **Studio Drafts UI (`imageAssetApi.ts`, `ImageAssetPanel.tsx`, `studio.css`)**: Made **`Real rasm / video topish`** the primary media CTA with a 1-click real-media picker grid (Video/Photo + source badge), local photo/MP4 upload, live inline `<video>`/`<img>` preview, and demoted **`AI rasm yaratish`** to a secondary fallback button.
- **Tests & Docs**: Added `backend/src/creative/real-media.service.spec.ts` and updated `docs/TELEGRAM_SPEC.md`. Static checks and `git diff --check` passed (`node`/`npm` unavailable inside confined snap shell).

## Universal Multi-Niche AI OS Phase 1 (Zero-Hardcode + Kanal DNA Skaneri) — 2026-12-19

- **Zero-Hardcode Brand DNA across frontend & backend (`useActiveBrand.ts`, `brand-dna.ts`, `telegram-html.ts`, `publication-media.service.ts`, `finish.ts`, `flow-prompts.ts`, `video.service.ts`, `instagram-daily.service.ts`, `draft-image.service.ts`, `visual-brief.service.ts`)**:
  - Added `useActiveBrand()` hook (fallback `'AI OS'`, auto-syncing `document.title`) and removed hardcoded `'TechTunez'` / `'@tech_tunez'` from `app/config.ts`, `Sidebar.tsx`, `VirtualOffice.tsx`, `StudioPage.tsx`, `RealVideoRemixer.tsx`, `ImageAssetPanel.tsx`, and `TelegramBotBuilder.tsx`.
  - Replaced hardcoded `@tech_tunez` Telegram footer with dynamic `normalizeChannelHandle` / `channelFooterFor` resolved from the active Brand DNA or Telegram target (omitting footer when unconfigured).
  - Replaced hardcoded `@tech_tunez` Reel watermark, cover handle, IT-only Flow prompts/hashtags, and FLUX.1 image direction with dynamic Brand DNA (`extractBrandDna`, `resolveBrandWatermark`) so any niche (football, cooking, finance, tech) adapts natively.
- **Kanal DNA Skaneri (`telegram-public-metrics.ts`, `channel-dna.service.ts`, `office.controller.ts`, `operations.module.ts`, `officeApi.ts`, `ChannelsPage.tsx`, `channels.css`)**:
  - Added `POST /api/office/brands/:id/scan-channel` to fetch public Telegram channel metadata & last 20–30 posts from `https://t.me/s/<username>`, analyze them via `ModelRouterService`, extract structured Brand DNA (`niche`, `audience`, `primaryLanguage`, `toneOfVoice`, `writingStyleRules`, `visualStyle`, `contentPillars`, `defaultHashtags`), and persist it onto `BrandProfile`.
  - Added **`Kanalni skanerlash (Avto-moslashish)`** UI card on `ChannelsPage.tsx` with `@username` input, live DNA preview, and instant app-wide brand refresh.
- **Tests & Verification**: Added `brand-dna.spec.ts` and `channel-dna.service.spec.ts` (verifying football channel `@futbol_uz` produces zero `TechTunez` strings). Static checks and `git diff --check` passed. `npm --prefix backend test -- --runInBand`, `npm run lint`, and `npm run build:all` could not run inside the confined snap shell (`node`/`npm` unavailable).

## Taqvim (`/#/planner`) 10/10 Content Calendar UX — 2026-12-19

- **Content-first Taqvim + Instagram daily milestones (`backend/src/atlas-command/office.service.ts`, `src/features/planner/PlannerPage.tsx`, `src/features/planner/planner.css`)**:
  - Replaced the native `<select>` filter with stylish pill tabs (`Barchasi | Telegram | Instagram | Tizim`) showing counts. By default (`Barchasi`), internal system/agent jobs (`opportunities`, `reserve`, `setup-discovery`, `setup-reserve`, `briefing`, `research`, `workflow-task`) are hidden into the `Tizim` tab so only real Telegram & Instagram content slots appear.
  - Updated `OfficeService.planner()` to synthesize Instagram's daily 10:00 Reel prep and 20:00 fallback post milestones (backed by `instagram-daily-plan:YYYY-MM-DD`) whenever no custom Instagram publication slots exist for the selected date.
  - Added an inline **`Nashr vaqtlarini sozlash`** (`Vaqtni o‘zgartirish`) panel wired to `GET /api/setup` and `PATCH /api/setup/schedules` (`setupApi.schedules`) so users can edit daily publish times, add slots (`+ Vaqt qo‘shish`, up to 4 per channel), remove slots, and immediately refresh the calendar.
  - Fixed `2026 M12 19` dates to clean Uzbek format (`19-dekabr, 2026`), focused the 3 top summary cards (`Bugungi nashrlar`, `Rejada`, `Bajarildi`) on real content slots with violet/amber/emerald dark accents, and color-coded schedule rows (Telegram sky blue `#38bdf8`, Instagram pink-violet `#ec4899`, emerald/amber/red status pills, plus linked draft title and failure reason display).
- **Verification**: Static checks (CSS braces, `uz-UZ` audit) and `git diff --check` passed. `npm --prefix backend test -- --runInBand`, `npm run lint`, `npm run build:all`, and live scheduler checks could not run inside the confined snap shell (`node`/`npm` unavailable).

## Tahlil 10/10 upgrade (O‘sish tahlili + Bozor tahlili) — 2026-12-19

- **O‘sish tahlili — Zernio post sync, Telegram `getChat` views & UI polish (`instagram.service.ts`, `telegram.service.ts`, `telegram-public-metrics.ts`, `metrics-sync.service.ts`, `intelligence.service.ts`, `GrowthPage.tsx`, `growth.css`)**:
  - Added `InstagramService.listPublishedPosts()` (`GET /posts?status=published`) and `MetricsSyncService.reconcileZernioPublishedPosts()` to reconcile all published Instagram Reels/posts into `ContentDraft` + `Publication` (with live Instagram URLs stored in `sourceUrls`).
  - Added `TelegramService.getChatUsername()` (`getChat`) so numeric channel IDs resolve their public `@username` before scraping `https://t.me/s/<username>`, plus `extractTelegramMessageId()` (supporting plain IDs, `chatId:msgId`, URLs, and albums) and 1-page `?before=` pagination.
  - Added `liveUrl` to `publicationReport`, mini views bar and direct external link icon (`↗`) per row in `GrowthPage.tsx`, hid `Barcha brendlar` when `brands.length <= 1`, removed the free-text format filter, and hid empty `Tajribalar` when 0 experiments exist.
- **Bozor tahlili — 10/10 UI, deduplication, AI/IT RSS sources & 1-click CTAs (`research.sources.ts`, `research.service.ts`, `intelligenceApi.ts`, `IntelligencePage.tsx`, `intelligence.css`, `StudioPage.tsx`, `ReelsStudio.tsx`)**:
  - Replaced the 6 flat gray tab boxes with a compact colorful dark pill tab bar (`violet/amber/cyan/emerald/rose/sky`), hid `Barcha brendlar` when `brands.length <= 1`, and replaced the dry search-unavailable note with a compact status pill + prominent `Trendlarni yangilash` (`POST /api/research/collect`) button.
  - Added near-duplicate trend/opportunity collapsing and raw patch/alpha release noise filtering in `IntelligencePage.tsx`, plus 1-click `Telegram Draft` and `Reel yaratish` (`/studio?channel=instagram&tab=reel&topic=...`, prefilled in `ReelsStudio.tsx`) CTAs on every trend and opportunity card.
  - Upgraded `RESEARCH_SOURCES` with Hacker News, TechCrunch AI, The Verge AI, OpenAI News, Google AI Blog, and GitHub Blog, and added idempotent `ResearchService.ensureDefaultSources()`.
- **Verification**: Updated unit tests in `telegram-public-metrics.spec.ts` and `metrics-sync.service.spec.ts`. Static checks (CSS braces, `uz-UZ` audit) and `git diff --check` passed. `npm --prefix backend test -- --runInBand`, `npm run lint`, `npm run build:all`, PostgreSQL tests, and live Telegram/Zernio/RSS checks could not run inside the confined snap shell (`node`/`npm` unavailable).

## Atlas schedule timezone fix, live metrics sync & Tahlil 10/10 UI — 2026-12-19

- **Atlas 1-hour schedule discrepancy fix (`backend/src/atlas/atlas-tools.ts`, `atlas.prompt.ts`, `atlas-tools.spec.ts`)**: `list_schedules` previously returned only `ScheduledJob` records, which include `setup-reserve:*` draft-preparation jobs scheduled 60 minutes prior (`09:28 / 13:00 / 19:00`). Enriched `list_schedules` to load exact brand-local (`Asia/Tashkent`) `publicationSlots` matching Rejada (`10:28 / 14:00 / 20:00`) and annotated `setup-reserve` jobs with `jobRole: 'draft-preparation-60m-before-publish'`, `runAtLocal`, and `preparesForPublishTime`. Added unit test in `atlas-tools.spec.ts`.
- **Live Telegram + Instagram metrics sync & Reels in Tahlil (`backend/src/intelligence/metrics-sync.service.ts`, `telegram-public-metrics.ts`, `growth.controller.ts`, `intelligence.controller.ts`, `intelligence.service.ts`, `video.service.ts`)**:
  - Added `POST /api/growth/sync` (and `/api/intelligence/growth/sync`) + `GET /api/growth/sync/status` + periodic 30-minute sync (guarded by `ENABLE_LOCAL_SCHEDULER=true`, `.unref()`'d).
  - Telegram sync fetches subscriber count via `getChatMemberCount` and parses public channel post views, reactions, and comments from `https://t.me/s/<username>` matching published message IDs (failing gracefully if unreachable or private).
  - Instagram sync backfills published Reels from `instagram-daily-plan:*` records, persists `ContentDraft` + `Publication` in `VideoService.publishReel()` for new Reels, updates `publicationReport` brand matching, and fetches Zernio post analytics when available with graceful fallback if unavailable on the current plan.
  - Added unit tests in `telegram-public-metrics.spec.ts` and `metrics-sync.service.spec.ts`.
- **Tahlil UI/UX refactor (`src/features/growth/GrowthPage.tsx`, `growth.css`, `growth.types.ts`, `src/services/growthApi.ts`, `src/features/studio/studioFormat.ts`, `src/features/intelligence/IntelligencePage.tsx`)**:
  - Added Kontent studiyasi-style top-level Telegram | Instagram channel switcher pills (replacing the buried dropdown), prominent `Statistikani yangilash` sync button with loading spinner + last-synced timestamp, 4 colorful dark-accent KPI cards (sky/violet/emerald/amber), zero-overflow fixed desktop table with inline per-post manual metric entry, and clean Uzbek dates (`18-dek`, `19-dek, 10:28`) eliminating `M12 18` artifacts across both Growth and Intelligence.
- **Verification**: Static checks (CSS braces, `uz-UZ` locale audit) and `git diff --check` passed. `npm --prefix backend test -- --runInBand`, `npm run lint`, `npm run build:all`, PostgreSQL tests, and live Telegram/Zernio checks could not run inside the confined snap shell (`node`/`npm` unavailable in sandbox).

## Concise agent references — 2026-12-19

- Added the repo map, Reels and Telegram specs, and the three-line Token-Saving Rule in `AGENTS.md`. Verified 57 file references across 42 bullet lines and ran `git diff --check`. Build, lint, automated tests, PostgreSQL and live checks were skipped for this documentation-only update.

## Daily Reel formats and cinematic Aura direction — 2026-12-19

- Daily ideas rotate through Aura, Fakt, Lifehack, Hikoya and Kelajak. The generator uses the previous stored idea when available, asks for a different subject and scenario, and retries repeated titles or angles. The Studio shows the format beside the daily idea, and Boshqa g‘oya advances the rotation.
- Both Studio and scheduled Flow packs receive the idea’s format and its visual direction. Aura defaults to two 8-second clips and validates 15–28 Uzbek narration words including the hook. Automatic music uses Brazilian Phonk, Drift Phonk or Cinematic Bass for Aura. Explicit music choices remain available.
- `npm run build:all`, `npm --prefix backend test -- --runInBand` (254 passed across 43 suites, zero skipped), `npm run lint` (zero errors), and `git diff --check` passed. Live model, Flow, ElevenLabs, browser and publishing checks were skipped. V1 and the existing PostgreSQL database were untouched.
- Focused PostgreSQL verification passed both selected integration tests (Reels API owner guard and independent Telegram/Instagram schedules) in a disposable cluster after verifying a pre-migration `pg_dump`. The other 30 integration tests were excluded by the test filter.
- Follow-up verification passed all 23 tests across the Flow prompt and Instagram daily suites (zero skipped) and `git diff --check`. This check required no code changes. Build, lint, the full backend suite, PostgreSQL and live integrations were not rerun.

## Reels Studio video effects — 2026-12-19

- Step 3 adds Video effekti beside the transition selector. Auto uses the Flow pack's validated AI edit plan, and Effektsiz (Toza) explicitly overrides it. Old packs without an effect default to clean footage.
- Added a 0.45s blur-to-focus opening, a subtle vignette with contrast and saturation, 0.15s RGB accents at the opening and clip joins, and a grayscale first clip that reveals color on Clip 2. Effects preserve the 1080×1920 framing and run before the hook and subtitle overlays.
- `npm run build:all`, `npm --prefix backend test -- --runInBand` (252 passed across 43 suites, zero skipped), `npm run lint` (zero errors), and `git diff --check` passed. Local FFmpeg accepted all four effect filters on a synthetic 1080×1920 input. Database integration, live AI generation, browser and publishing checks were skipped. V1 and PostgreSQL were untouched.

## Reels Studio CapCut presets and local trend music — 2026-12-19

- Step 3 adds Horizontal Whip, Zoom Punch, Glitch / Slice, Clock / Radial and Dark Flash. Manual presets use 0.22–0.32s FFmpeg joins, with a subtle local whoosh or impact in the absence of narration. Avto (AI) follows the existing edit plan. The Studio submits the selection to `POST /api/video/reels/assemble`; the original assembly route remains available to existing callers.
- The music selector offers Brazilian Phonk / Montagem, Drift Phonk, Dark Tech-Trap, Jersey Club / Viral Bounce and Cinematic Bass Drop. Trend Auto lets the pack choose a genre for the topic. The copyable Google Flow Music brief and the explicit ElevenLabs Music action use the same instrumental prompt.
- The owner-only music library stores validated MP3 uploads up to 10 MiB under `backend/data/music-library/`. Step 3 saves and selects new uploads and provides single-click selection and inline playback for existing tracks. Library files have unique safe names and are excluded from Git.
- `npm run build:all`, `npm --prefix backend test -- --runInBand` (246 passed across 43 suites, zero skipped), `npm run lint` (zero errors), and `git diff --check` passed. A local API and FFmpeg check exercised the owner guard, MP3 validation, upload, listing, ranged playback and a Zoom Punch render using the saved track. The output was 1080×1920 with audio. Live Flow, ElevenLabs, Instagram publishing and browser checks were skipped.
- `npm --prefix backend run test:postgres` passed 29 of 32 tests, with zero skipped, in a disposable cluster after verifying its pre-migration `pg_dump`. The Reels owner-guard test passed. The three failures were the publishing retry daily limit (HTTP 201 instead of 403), Agent Intelligence (`DEFERRED` instead of `FAILED`), and Autonomous Office (HTTP 201 instead of 403). V1 and the existing PostgreSQL database were untouched.

## Reels Studio pacing and chronological Flow assembly — 2026-12-19

- The Studio prioritizes 16s and 24s presets. Flow prompt packs validate the full Uzbek narration, including the opening hook, against 25–34 words and 180–230 characters for two clips, and 38–48 words and 270–330 characters for three clips. The prompts target roughly 1.9 spoken words per second and request one concrete, visually matched beat per clip.
- The FFmpeg assembly starts on Clip 1 with the hook overlay. It shortens long voice pauses using `silenceremove` with a 0.35s threshold, keeps a short pause, and applies `atempo=1.06` before probing the PCM narration. The joined timeline can stretch up to 1.20× with zero `tpad` holds. The Studio returns a shorter-take message when the processed narration cannot fit.
- Captions use the processed narration duration and clean Uzbek script. Optional local Whisper supplies timings only. Exact matching word cues use their original boundaries, with punctuation-weighted timing available when those cues cannot be matched. An uploaded voice without a script renders without captions.
- Verification passed for `npm run build:all`, `npm --prefix backend test -- --runInBand` (223 passed across 42 suites, zero skipped), `npm run lint` (zero errors), and `git diff --check`. Local FFmpeg rendered two synthetic 1080×1920, 30 fps reels with a paused narration fixture, music, hook and captions. The two- and three-clip exports were 17.687s and 22.380s. The `freezedetect` check at −70 dB reported zero holds of 0.2s or longer in either export.
- Live Google Flow, ElevenLabs, Whisper, Instagram publishing, and browser checks were skipped. Visual quality, real Uzbek speech alignment, and Flow credit savings remain unmeasured. PostgreSQL checks were skipped because this task changed media preparation and rendering. No migrations or service restart were performed.

## Reels Studio: never cut off voiceover, punctuation/Whisper-timed captions & hookTitle tofu fix — 2026-12-19

- **Never cut off voiceover (`backend/src/video/finish.ts`)**: Probed `voiceDuration` via `ffprobe` in `assembleReel()`. When joined clip duration is shorter than `voiceDuration + 0.5s`, extended the final frame smoothly with `tpad=stop_mode=clone:stop_duration=...` before overlays/fade-out and updated `total` so narration finishes completely before the clean fade-out.
- **Speech-accurate clean Uzbek Latin subtitles (`backend/src/video/captions-ass.ts`, `finish.ts`)**: Increased punctuation pause weights in `wordWeight()` (`+5.0` for `.!?`, `+3.0` for `:;`, `+2.2` for `,`). Upgraded `alignTextToSegments()` to map clean script words proportionally across merged disjoint Whisper speech windows (skipping silent pauses while never outputting Whisper's garbled text). Updated `buildReelCaptionsAss()` to harvest local Whisper timing segments when they cover at least 45% active / 60% outer span of the voiceover duration, falling back cleanly to punctuation-weighted timing otherwise.
- **Eliminate remaining `"□"` tofu box in `hookTitle` (`backend/src/video/finish.ts`)**: Routed `formatHookTitle()` through `normalizeUzbekLatin()` (strict single-line printable ASCII, stripping `\u00A0`, `\r`, `\n`, zero-width/control chars, emojis, and non-basic-Latin glyphs) and split multi-line hooks into separate single-line `drawtext` files (`hook.txt` at `y=220`, `hook-2.txt` at `y=292`, `fontsize=46`) so zero `\n` ever enters FFmpeg `drawtext`.
- **Tests (`captions-ass.spec.ts`, `remix-real-video.spec.ts`)**: Added unit tests verifying final-frame `tpad` extension to `voiceDuration + 0.5s`, punctuation pause weighting + gap-skipping segment alignment, and `hookTitle` sanitization (`\u00A0`, `\r\n`, emojis, modifier apostrophes).
- **Verification**: Python static checks (imports, whitespace, TS delimiter balance, duration math) and `git diff --check` passed. Host terminal commands (`npm --prefix backend test`, `npm run lint`, `npm run build:all`, `systemctl --user restart ai-os-v2.service`) could not run inside the confined snap shell.

## Reels Studio: permanent @tech_tunez watermark, visual-to-word matching & callout badges — 2026-12-18

- **Permanent subtle channel watermark (`backend/src/video/finish.ts`)**: Added a clean semi-transparent `@tech_tunez` signature (`DejaVu Sans`, `28px`, `white@0.60`, soft dark shadow `black@0.65`, `x=64, y=172` inside Instagram's top-left safe zone, `expansion=none`) to every Reel rendered by `assembleReel()`.
- **Visual variety, non-talking-head structure & literal visual-to-word matching (`backend/src/video/flow-prompts.ts`)**: Banned 3 repetitive "person talking at desk" shots in a row; required distinct visual angles/objects across clips matching the exact noun/concept spoken in each clip's Uzbek voiceover (AI → neural nodes/microchip, secrets/API key → padlock/vault/shield, server/cloud → server racks/fiber optics, code/test → macro keyboard/clean dark workspace). Relaxed `visualAnchor` to unify lighting/grade/lens/texture while letting each clip show its own matching subject.
- **Sanitized `calloutBadges` (`flow-prompts.ts`, `finish.ts`, `video.controller.ts`, `ReelsStudio.tsx`)**: Added optional `calloutBadges` (2–4 words per clip, normalized via `normalizeUzbekLatin()` to strict ASCII Uzbek Latin, capped at `32` chars and `clipCount`). Wired `calloutBadges` from `ReelsStudio.tsx` through `POST /api/video/assemble` (`limits.fields: 8`) into `assembleReel()`, rendering each badge via `textfile=badge-<i>.txt` (`expansion=none`, dark pill `#0f1220@0.82`, yellow text `#FACC15`, `y=310`, `0.25s` fade-in/out) aligned to each body clip's timeline window without overlapping `hookTitle` (`t >= 2.55s` when hook is present).
- **Tests (`remix-real-video.spec.ts`, `flow-prompts.spec.ts`)**: Added assertions verifying the `@tech_tunez` watermark, sanitized `calloutBadges` file writes and non-overlapping `between(t,...)` windows, prompt rules (`VISUAL VARIETY & NON-TALKING-HEAD RULE`, `LITERAL VISUAL-TO-WORD MATCHING`), and `calloutBadges` parsing/capping.
- **Verification**: Python static checks (imports, whitespace, TS/TSX delimiter balance, badge window math) and `git diff --check` passed. Host terminal commands (`npm --prefix backend test`, `npm run lint`, `npm run build:all`, `systemctl --user restart ai-os-v2.service`) could not run inside the confined snap shell.

## Reels Studio: clean Uzbek script captions, mute clip audio on voiceover & hookTitle sanitization — 2026-12-18

- **Never overwrite clean Uzbek script with garbled Whisper text (`backend/src/video/captions-ass.ts`, `finish.ts`)**: Updated `buildReelCaptionsAss()` to always render the exact supplied `captionText` words aligned proportionally across the voiceover MP3's duration (bounded by video length), falling back to local Whisper only when no script text is provided. Added `alignTextToSegments()` in `captions-ass.ts` and updated `generateAssSubtitles()` so even if both `text` and `segments` are supplied, `text` is strictly preserved and `segments` contribute only their `[start, end]` timing span. Kept bold white + yellow active-word `CapCut` styling (`MarginV: 420`).
- **Mute all native Google Flow clip audio when voiceover is present (`backend/src/video/finish.ts`)**: Skipped decoding/mixing clip `[index:a:0]` streams, `acrossfade`, and `[ambient]`/`[bed]` whenever a voiceover (API TTS or custom uploaded MP3) is supplied, so only `[voice]` + sidechain-ducked `[music]` (or `[voice]` alone) are emitted to `[aout]`.
- **Sanitize `hookTitle` against tofu boxes (`backend/src/video/finish.ts`)**: Exported `formatHookTitle()` and stripped `\r`/`\n`/`\t`, control/format chars, zero-width & bidi chars, variation selectors, regional indicator flags, and emojis/other symbols (`\p{Extended_Pictographic}`, `\p{So}`), while normalizing modifier apostrophes (`\u02BB`/`\u02BC`) to `’` so FFmpeg `drawtext` with DejaVu Sans Bold never renders `"□"`.
- **Concrete script specificity (`backend/src/video/flow-prompts.ts`)**: Added `CONCRETE SPECIFICITY RULE` to `FlowPromptsService.create()` banning vague warnings (`"bu ma’lumotni yozmang"`, `"ortiqcha ma’lumot bermang"`) and requiring concrete real-world examples (`.env` API key, database password, client phone number, 16-digit bank card number, SMS verification code, private repo token).
- **Tests (`captions-ass.spec.ts`, `remix-real-video.spec.ts`, `flow-prompts.spec.ts`)**: Added unit tests for clean script preference over garbled segment text, muting native clip audio when voiceover is present, writing clean script words to `captions.ass`, `formatHookTitle()` sanitization, and the `CONCRETE SPECIFICITY RULE` prompt guard. Fixed `remix-real-video.spec.ts` to filter specifically for the `ffmpeg` call containing `-filter_complex`.
- **Strict Uzbek Latin subtitle normalization (`backend/src/video/captions-ass.ts`, `captions-ass.spec.ts`)**: Added `normalizeUzbekLatin()` (called by `proportionalWords()` and `escapeAssText()`) to transliterate Uzbek Cyrillic (`Ў`/`Ғ`/`Қ`/`Ҳ`/`Ш`/`Ч`/etc.), replace foreign diacritics (`č`/`š`/`ş`/`ğ`/`ž`/`ñ`/etc.) via explicit map + `NFKD`, normalize curly/modifier apostrophes (`ʻ`, `ʼ`, `‘`, `’`) to ASCII `'`, strip emojis/zero-width/control/non-ASCII chars, and guarantee zero `"□"` tofu boxes in ASS rendering. Added unit tests covering Cyrillic, diacritics, apostrophes, emojis, and strict ASCII output.
- **Verification**: Python static checks (imports, whitespace, TS delimiter balance) and `git diff --check` passed. Host terminal commands (`npm --prefix backend test`, `npm run lint`, `npm run build:all`, `systemctl --user restart ai-os-v2.service`) could not run inside the confined snap shell.

## Reels Studio: custom voiceover MP3 upload, caption/hashtags & seamless clip joins — 2026-12-18

- **Custom voiceover MP3 upload (`video.controller.ts`, `video.service.ts`, `finish.ts`, `ReelsStudio.tsx`)**: Added optional `voice` file field (`maxCount: 1`, `<= 10 MB`, `.mp3`, `limits.files: 10`) on `POST /api/video/assemble` and `stagedVoice` support in `VideoService.assemble()` / `assembleReel()` (validated via `reelInput(..., true)` and cleaned up in `finally`). Added `"Ovoz MP3 (ElevenLabs saytdan yuklangan)"` beside `"Musiqa MP3 (ixtiyoriy)"` in Step 3; uploading a custom MP3 bypasses API TTS, clears any stale API-generated voice, keeps music ducking (`sidechaincompress`) and Whisper/ASS auto-captions active.
- **Auto-generated Instagram caption & hashtags (`flow-prompts.ts`, `ReelsStudio.tsx`)**: Added `instagramCaption` (1–2 punchy Uzbek lines + CTA) and `hashtags` (8–12 normalized/deduplicated Uzbek + English tech tags, with safe defaults when omitted) to `FlowPromptsService.create()` prompt, JSON schema, and response. Rendered a `"Caption & teglar"` card in Step 2 with a 1-click `Nusxalash` button and prefilled the Instagram publish caption with it.
- **Seamless clip joins (`finish.ts`, `flow-prompts.ts`)**: Strictly normalized every clip before joining (`scale=1080:1920:force_original_aspect_ratio=increase:out_color_matrix=bt709:out_range=tv,crop=1080:1920:(iw-1080)/2:(ih-1920)/2,setsar=1,fps=30,format=yuv420p,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709:range=tv` plus matching output BT.709 TV flags). Trimmed `0.12s` off leading and trailing edges for clips `>= 4s` (and aligned the 2s hook window to avoid the trailing dead edge). Updated `xfade` durations to `0.40s` (`fast`) / `0.45s` (`balanced`) / `0.50s` (`dramatic`), switched preset transitions to smooth sets (`zoomin`/`smoothleft`/`circleopen`, `dissolve`/`smoothleft`/`fade`, `circleopen`/`zoomin`/`smoothleft`), and upgraded `acrossfade` curves to equal-power `qsin`.
- **Tests (`remix-real-video.spec.ts`, `flow-prompts.spec.ts`)**: Updated `assembleReel` expectations for `0.12s` edge trims, BT.709 normalization, `0.45s`/`0.50s` `xfade`, and `qsin` `acrossfade`; added a test covering custom staged voiceover MP3 (ducking + ASS captions + path validation) and skipping edge trim on `< 4s` clips; added `flow-prompts.spec.ts` assertions for `instagramCaption` and normalized/deduplicated `hashtags`.
- **Verification**: Python static checks (imports, whitespace, TS/TSX delimiter balance) and `git diff --check` passed. Host terminal commands (`npm --prefix backend test`, `npm run lint`, `npm run build:all`, `systemctl --user restart ai-os-v2.service`) could not run inside the confined snap shell.

## CapCut-grade Reels prompts, FFmpeg transitions/motion/ducking & studio fixes — 2026-12-18

- **Dynamic AI `editPlan` directing (`flow-prompts.ts`, `finish.ts`, `video.controller.ts`, `ReelsStudio.tsx`, `remix-real-video.spec.ts`)**: Added `editPlan` (`transitionPreset`: `energetic` | `cinematic` | `punchy`, `pace`: `fast` | `balanced` | `dramatic`, `musicMood`) to `FlowPromptsService.create()` schema and response (with safe defaults when omitted). Added `resolveEditPlan()` in `finish.ts` mapping each preset/pace to FFmpeg transition sequences, `xfadeDuration` (`0.22`/`0.28`/`0.36s`), opening zoom settle (`1.10`/`1.08`/`1.05`), body push-in gain, optional white opening flash (`energetic` + `fast`), and fade timings. Forwarded `editPlan` from `ReelsStudio.tsx` through `POST /api/video/assemble` (`fields: 7`), displayed the chosen `musicMood` pill in Step 2, and added unit tests in `remix-real-video.spec.ts` (`cinematic` + `dramatic` assembly) and `flow-prompts.spec.ts` (default fallback + parsed `editPlan` / `musicMood`).
- **Director-grade Google Flow & music prompts (`backend/src/video/flow-prompts.ts`)**: Banned abstract counting/token/disc metaphors (e.g., `"four silver discs, five red discs"`) and hard-to-count prop choreography; required instantly readable human B-roll communicating emotion/story on mute within `1.5s` while keeping strict NO-text/NO-UI rules (key numbers/hooks stay in FFmpeg Uzbek overlays and ASS captions). Upgraded `musicPrompt` guidance and suffix from flat minimal loops to punchy Reels energy (tech-trap / UK-garage / energetic synth-pulse at `118–132 BPM`, `1.5s` tension build → beat drop → groove → clean hit/fade-out, instrumental only).
- **CapCut-grade FFmpeg effects & audio mix (`backend/src/video/finish.ts`, `remix-real-video.spec.ts`)**: Added `0.35s` opening fade-in + punchy `1.08 → 1.0` zoom settle on the 2s hook segment, gentle `1.0 → 1.05` push-in motion on body clips (`scale` + `crop` with `settb=1/30` / `yuv420p`), alternating `0.28s` `xfade` transitions (`zoomin`, `smoothleft`, `fadeblack`, `slideleft`, `fadewhite`) paired with `acrossfade` for A/V sync (gracefully falling back to plain `concat` if any segment is `< 0.84s`), `0.4s` closing fade-out, and `sidechaincompress` music ducking under Uzbek voiceover (plus `0.4s` fade-in / `0.9s` fade-out). Updated `remix-real-video.spec.ts` to assert synced `17.44s` duration, `xfade`/`acrossfade`, fades, opening zoom, and `sidechaincompress` ducking (plus `ReelsStudio.tsx` / `InstagramDailyPlan.tsx` UI fixes from the prior pass).
- **Verification**: Python static checks (imports, whitespace, TS delimiter balance) and `git diff --check` passed. Host terminal commands (`npm --prefix backend test`, `npm run lint`, `npm run build:all`, `systemctl --user restart ai-os-v2.service`) could not run inside the confined snap shell.

## UI micro-interactions & concise studio tab labels — 2026-12-18

- **Concise studio tab labels (`src/features/studio/StudioPage.tsx`, `StudioTabs.tsx`)**: Renamed `Qoralamalar` → `Draftlar`, `Rejalashtirilgan` → `Rejada`, and `Nashrlar` → `Joylangan` (keeping `G‘oyalar`, `Bugungi Reel`, and `Postlar & Carousel`).
- **GPU-accelerated micro-interactions & skeletons (`src/styles/global.css`, `src/features/studio/studio.css`, `src/features/atlas/atlas.css`)**: Added lightweight `transform`/`opacity` keyframes (`aiosFadeUp`, `aiosFadeIn`, `aiosPulseDot`, `aiosShimmer`), a sliding active pill indicator on `.studio-channel-switch::before` (`220ms cubic-bezier(0.22, 1, 0.36, 1)`), fade-up transitions on tab panel switches (`.studio-tab-panel`) and accordions, capped staggered card entrances (max `120ms` delay), subtle hover lift + accent border glow, tactile `scale(0.98)` press feedback on primary buttons, pulsing active dots on live jobs/milestones, smooth slide-in + backdrop fade on `AtlasCanvasDrawer`, shimmer `.aios-skeleton-card` loading placeholders in `ContentWorkspace`, `ScheduledPosts`, `PublicationHistory`, `ReviewedIdeas`, and `AtlasExecutionCard`, and strengthened `@media (prefers-reduced-motion: reduce)`.
- **Reels Studio & Instagram 20:00 badge fixes (`ReelsStudio.tsx`, `InstagramDailyPlan.tsx`, `studio.css`)**: Bounded Step 3 per-clip uploaders to `pack.clips.slice(0, 8)` in a single `.reels-clip-row` grid (and rendered at most one multi-file `Flow MP4 kliplari` picker only when no pack clips exist). Moved the ElevenLabs `Ovoz` selector dropdown directly above `Ovoz yaratish (ElevenLabs)` and kept it visible (with loading / fallback standard-voice state and `voicesStatus` error note) whenever ElevenLabs is not explicitly disabled. Updated `InstagramDailyPlan.tsx` so the `20:00` milestone badge only shows `Tekshirilmoqda` (pulsing) during the active `20:00–20:15` window with live status loaded, and shows calm `Kutilmoqda` afterward when no job is running.
- **Verification**: Python static checks (imports, whitespace, CSS braces) and `git diff --check` passed. Host terminal commands (`npm run lint`, `npm run build:all`, `systemctl --user restart ai-os-v2.service`) could not run inside the confined snap shell.

## Rotating 6-style TechTunez FLUX.1 visual system — 2026-12-18

- **Curated 6-style rotation (`backend/src/creative/visual-styles.ts`)**: Replaced the single locked dark-neon prompt with 6 rotating editorial tech styles (`Dark Neon Studio`, `Clean Minimal Editorial`, `Warm Cinematic Workspace`, `3D Glassmorphism Abstract`, `Macro Tech Detail`, `High-Contrast Duotone Poster`). Added `pickTechTunezStyle()` (avoiding the most recently used style per `brand:platform` key, even with identical topic seeds), `detectStyleId()` (to read the last style from stored `DraftImageAsset.prompt` across restarts), `TECHTUNEZ_IMAGE_GUARDRAILS` (closer framing without excessive top margin, topic-matched subjects instead of "developer at two monitors", zero garbled AI text/watermarks/cheap flat clipart), and `normalizeBrandCasing()` (strict `TechTunez` casing).
- **Wired across image builders (`draft-image.service.ts`, `visual-brief.service.ts`, `atlas-tools.ts`, `instagram-daily.service.ts`)**: Updated `DraftImageService.prepare()` to look up the latest generated `DraftImageAsset.prompt` for the same brand/platform to prevent back-to-back repeats across restarts. Updated `visual-brief.service.ts` criteria, `AtlasToolsService` `generate_image`/`publish_draft`, and `InstagramDailyService` 20:00 fallback image generation.
- **Tests**: Added `backend/src/creative/visual-styles.spec.ts` (4 cases verifying 6 distinct styles, no back-to-back repeats across 18 runs including identical seeds, persisted `excludeId` / `detectStyleId` + guardrails, and `TechTunez` casing).
- **Verification**: Python static checks (imports, whitespace) and `git diff --check` passed. Host terminal commands (`npm --prefix backend test`, `npm run lint`, `npm run build:all`, `systemctl --user restart ai-os-v2.service`) could not run inside the confined snap shell.

## Daily autonomous Instagram scheduler (10:00 prep + 20:00 fallback) — 2026-12-18

- **Persistent daily state & scheduler (`backend/src/video/instagram-daily.service.ts`)**: Added `InstagramDailyService` storing per-`Asia/Tashkent` day plans in existing `OfficeInboxItem` (`dedupeKey: instagram-daily-plan:YYYY-MM-DD`, zero Prisma migration) with `dayKey`, `prepStatus` (`PENDING | READY | FAILED`), `idea`, `pack`, `remindedAt`, `outcome` (`PENDING | REEL_PUBLISHED | AUTO_POST_PUBLISHED | SKIPPED`), `outcomeDetail`, and `externalId`. Runs on startup (`12s` delay) and every `10m` (both `.unref()`'d), respecting `ENABLE_LOCAL_SCHEDULER=true`, `emergencyStop`, and `officePaused`.
  - **10:00 AM prep + boot catch-up**: Generates `daily-reel-idea` + Google Flow 8s Prompt Pack once per day and sends ONE deduplicated Uzbek DM to `TELEGRAM_OWNER_CHAT_ID` (via `OwnerAlertDelivery` key `instagram-daily-reminder:YYYY-MM-DD` and `TelegramService.sendOwnerAlert`) with topic, hook, prompt count, 20:00 reminder, and `http://127.0.0.1:3000/#/studio`.
  - **20:00 PM fallback + boot catch-up**: Checks `Publication` table for today's `PUBLISHED`/`PUBLISHING` Instagram posts first (marking `REEL_PUBLISHED` without double-posting). Otherwise generates a dark-neon FLUX.1 `[schnell]` image via `CloudflareImageProvider` (with strict free-tier verification and `CreativeService.render()` local fallback, zero paid fallback), normalizes via `InstagramService.jpeg()`, publishes via `InstagramService.uploadMedia()` + `publishMedia()`, marks `AUTO_POST_PUBLISHED`, and sends ONE deduplicated confirmation DM (`instagram-daily-outcome:YYYY-MM-DD`).
- **API, module & UI (`video.controller.ts`, `video.module.ts`, `src/features/studio/InstagramDailyPlan.tsx`)**: Imported `CreativeModule` in `VideoModule`, exposed `GET /api/video/reels/daily-status` (returning live plan + `nextMilestone`), marked `REEL_PUBLISHED` after `POST /api/video/reels/publish`, and connected `InstagramDailyPlan.tsx` to display real live `prepStatus`, `outcome`, and `Bot eslatmasi yuborildi`.
- **Tests**: Added `backend/src/video/instagram-daily.service.spec.ts` (3 cases verifying 10:00 catch-up + single DM dedupe, 20:00 skip when already published today, and 20:00 auto dark-neon image post + DM + no double-post on second tick).
- **Verification**: Python static checks (imports, whitespace) and `git diff --check` passed. Host terminal commands (`npm --prefix backend test`, `test:postgres`, `npm run lint`, `npm run build:all`, `systemctl --user restart ai-os-v2.service`) could not run inside the confined snap shell.

## Kontent studiyasi channel-separated redesign (Telegram / Instagram) — 2026-12-18

- **Dedicated channel switcher & workspaces (`src/features/studio/StudioPage.tsx`, `studio.css`)**: Replaced the flat studio tabs with a top-level segmented channel switcher featuring `<BrandIcon>` icons and live draft counts (**Telegram** with blue accent badge, **Instagram** with pink/orange gradient badge), persisted in `localStorage` (`aios.studio.channel`) and URL query (`?channel=...&tab=...`). Preserved legacy `?view=` deep links and `/studio/content-bank`.
- **Clean sub-tabs per channel**:
  - **Telegram**: `Qoralamalar`, `Rejalashtirilgan`, `Nashrlar`, `G‘oyalar` (filtered strictly to Telegram / general ideas).
  - **Instagram**: `Bugungi Reel` (default, embedding `<ReelsStudio />` directly with `#reels-upload-step` anchor), `Postlar & Carousel` (Instagram drafts + `<CreativeProjects kind="carousel" />`), `Rejalashtirilgan`, `Nashrlar`.
- **`Bugungi Instagram rejasi` card (`src/features/studio/InstagramDailyPlan.tsx`)**: Added a 2-milestone `Asia/Tashkent` timeline card at the top of the Instagram workspace (`10:00` — `Reels g‘oyasi va promptlar tayyor` (`Tayyor` / `Kutilmoqda`), `20:00` — `Yuklanmasa, avto rasmli post chiqadi` (countdown / `Bajarilyapti` / `Bajarildi`)) with a primary **`Video va musiqa yuklash`** CTA jumping straight to Step 3 of `ReelsStudio`.
- **Card polish & filter cleanup (`ContentWorkspace.tsx`, `ScheduledPosts.tsx`, `PublicationHistory.tsx`, `studioFormat.ts`)**: Added optional `channel` prop to hide the redundant `Barcha platformalar` dropdown inside dedicated workspaces and filter items strictly to the active channel. Added explicit Uzbek short-month date helpers (`18 dek`, `18 dek, 21:00` without ICU `M12` artifacts) and crisp status chips (`Rasm bor`, `Matnli`, `Joylangan`, `Kutishda`) on `DraftRow` cards.
- **Verification**: Python static checks (imports, whitespace, CSS braces, TS/TSX delimiter balance) and `git diff --check` passed. Host terminal commands (`npm run lint`, `npm run build:all`, `systemctl --user restart ai-os-v2.service`) could not run inside the confined snap shell.

## TechTunez dark-neon visual palette & sharper Uzbek Telegram copy — 2026-12-18

- **Brand visual palette & casing (`backend/src/creative/draft-image.service.ts`, `backend/src/orchestration/visual-brief.service.ts`, `backend/src/atlas/atlas-tools.ts`)**: Added `TECHTUNEZ_VISUAL_STYLE` (deep navy-charcoal `#0f1220`, subtle purple `#7c5cff` and cyan neon rim lighting, crisp studio editorial look, no bright cream/yellow flat clipart background, no text/letters/logos inside AI images) and `fitFluxPrompt()` (keeps prompts within `880` chars so `CloudflareImageProvider`'s 900-char slice preserves guardrails). Added `normalizeBrandCasing()` enforcing strict `TechTunez` casing (never `Techtunez`) on watermarks and `renderLocal()` brand labels. Updated `visual-brief.service.ts` criteria for TechTunez and reused `TECHTUNEZ_VISUAL_STYLE` in `AtlasToolsService`.
- **Sharper Uzbek Telegram copy (`backend/src/orchestration/content-production.service.ts`)**: Updated `editorial-copy` Telegram instructions to ban generic cliché openings (e.g., `"Sun’iy intellekt dasturchini almashtira oladimi?"`), favor concrete hooks with real tool names/shortcuts/numbers/observations, double-check Uzbek possessive/grammar agreement (`"sizning o‘rningizni"` vs `"sizning o‘rnini"`), and keep varied HTML formatting comfortably under 980 chars so the automatic `@tech_tunez` footer fits within `<= 1024` chars.
- **Verification**: Python static checks (imports, whitespace) and `git diff --check` passed. Host terminal commands (`npm --prefix backend test`, `npm run lint`, `npm run build:all`, `systemctl --user restart ai-os-v2.service`) could not run inside the confined snap shell.

## Telegram HTML formatting, varied Uzbek style & `@tech_tunez` footer — 2026-12-18

- **Safe Telegram HTML helper (`backend/src/publishing/telegram-html.ts`)**: Added `sanitizeTelegramHtml()` (whitelisting `<b>`, `<i>`, `<u>`, `<s>`, `<tg-spoiler>`, `<code>`, and `<a href="http(s)://...">`, escaping stray `&`/`<`/`>` and disallowed tags/attributes, auto-closing/balancing nested tags), `stripTelegramHtml()`, `appendChannelFooter()` / `hasChannelFooter()` (`\n\n📲 @tech_tunez`, deduplicated against `@tech_tunez` and `t.me/tech_tunez`), and HTML-aware `truncateTelegramHtml()` (never cutting mid-tag/mid-entity and always closing open tags in LIFO order).
- **Telegram `parse_mode: 'HTML'` + plain-text fallback (`backend/src/publishing/telegram.service.ts`)**: Updated `publishText`, `publishPhoto`, `publishVideo`, and `publishAlbum` (caption on `media[0]`) to sanitize HTML and send `parse_mode: 'HTML'`, falling back automatically to stripped plain text with a `Logger.warn` if Telegram rejects with `can't parse entities`.
- **HTML-aware caption fitting & footer (`backend/src/publishing/publication-media.service.ts`)**: Updated `fitTelegramMediaCaption()` to preserve the single `\n\n📲 @tech_tunez` footer (and `sourceUrls` when they fit) and trim HTML bodies cleanly within `1024` chars without unclosed tags. Appended deduplicated footer and HTML sanitization for text-only Telegram posts (`4096` limit unchanged); Instagram (`2200`) unchanged.
- **Varied Telegram copywriter prompt (`backend/src/orchestration/content-production.service.ts`)**: Updated `editorial-copy` instructions for Telegram to encourage varied openings/layouts, `<b>`/`<i>`/`<tg-spoiler>`/`<code>` formatting, and tasteful topic-appropriate emojis (noting the `@tech_tunez` footer is appended automatically on publish).
- **Tests**: Expanded `backend/src/publishing/publication-media.service.spec.ts` to 7 cases covering HTML escaping/whitelist, unclosed/misnested tag repair, `@tech_tunez` footer deduplication, >1050-char draft fitting with URL, >1024-char HTML caption trimming with balanced tags, trailing URL dropping, and tight-budget truncation.
- **Verification**: Python static checks (imports, whitespace) and `git diff --check` passed. Host terminal commands (`npm --prefix backend test`, `test:postgres`, `npm run lint`, `npm run build:all`, `systemctl --user restart ai-os-v2.service`) could not run inside the confined snap shell.

## Image `publishingTextOnly` reset, Cloudflare Free Plan fix & Atlas Markdown links — 2026-12-18

- **Clear `publishingTextOnly` on image attach (`backend/src/creative/draft-image.service.ts`, `backend/src/atlas/atlas-tools.ts`)**: Set `publishingTextOnly: false` atomically whenever `DraftImageService.prepare()` sets `activeImageId` on a `ContentDraft`, and also cleared `publishingTextOnly: false` (incrementing `revision`) in `AtlasToolsService` `publish_draft` when `withImage: true` on a draft that already has an `activeImageId`.
- **Cloudflare Free Plan verification (`backend/src/creative/cloudflare-image.provider.ts`, `cloudflare-image.provider.spec.ts`)**: Accepted zero-price `Cloudflare Free Plan` / `Workers Free` subscriptions with state `Provisioned`, `Paid`, or `Active` (fixing live `"Cloudflare Free Plan:Paid"`), while strictly blocking any active `Workers Paid`, non-zero price, or contract subscription.
- **Atlas Markdown links (`src/features/atlas/SafeMarkdown.tsx`)**: Rendered `[label](https://...)` / `[label](http://...)` inline markdown links as clickable `<a className="atlas-inline-link" target="_blank" rel="noopener noreferrer">` tags after `URL` protocol validation (blocking `javascript:`/`data:`).
- **Tests**: Added 2 test cases in `cloudflare-image.provider.spec.ts` (`Cloudflare Free Plan:Paid`/`Active` allowed vs `Workers Paid`/non-zero price blocked) and 1 test case in `atlas-tools.spec.ts` (`publish_draft` `withImage: true` clearing `publishingTextOnly`).
- **Verification**: Python static checks (imports, whitespace) and `git diff --check` passed. Host terminal commands (`npm --prefix backend test`, `npm run lint`, `npm run build:all`, `systemctl --user restart ai-os-v2.service`) could not run inside the confined snap shell.

## Telegram media caption fitting, pre-dispatch diagnostics, Cloudflare logging & Atlas polish — 2026-12-18

- **Telegram media caption fitting (`backend/src/publishing/publication-media.service.ts`, `publication-media.service.spec.ts`)**: Added `fitTelegramMediaCaption()` so Telegram photo/video captions exceeding `1024` chars are trimmed cleanly at a sentence or word boundary (with `...`, never cutting mid-word or mid-URL, dropping trailing URLs only if needed) instead of throwing `BadRequestException`. Instagram (`2200`) and text-only Telegram (`4096`) limits remain unchanged. Added 4 unit tests in `publication-media.service.spec.ts`.
- **Pre-dispatch error diagnostics (`backend/src/publishing/publishing.service.ts`)**: Added `Logger.warn` and `sanitizePublishError()` when a publish fails before dispatch (`!dispatchStarted`), recording the sanitized `detail` snippet in `auditLog.details` alongside `reason: 'BLOCKED_BEFORE_SUBMISSION'` (keeping `PublicationAttempt.reason` unchanged for `app.e2e.cjs` compatibility).
- **Cloudflare free-tier fallback diagnostics (`backend/src/creative/cloudflare-image.provider.ts`)**: Added Nest `Logger.warn` logging the exact HTTP status, payload/pagination issue, active Workers subscription summary, plan mismatch fields, or config-format issue (never logging the API token) whenever `verifiedFreePlan()` fails.
- **Atlas UI & prompt polish (`src/features/atlas/atlas.css`, `backend/src/atlas/atlas.prompt.ts`)**: Removed the inner double focus outline on `.atlas-composer-input:focus` / `:focus-visible` (overriding global `textarea:focus-visible` while keeping `.atlas-composer-box:focus-within`). Instructed Atlas never to print raw internal UUIDs (draft/publication/workflow/task IDs) in normal Uzbek replies unless explicitly asked.
- **Verification**: Python static checks (imports, whitespace, CSS braces, TS delimiter balance) and `git diff --check` passed. Host terminal commands (`npm --prefix backend test`, `test:postgres`, `npm run lint`, `npm run build:all`, `systemctl --user restart ai-os-v2.service`) could not run inside the confined snap shell.

## Owner publish limit override & Atlas auto-image chaining — 2026-12-18

- **Owner override for `dailyPostLimit` (`backend/src/publishing/publishing.service.ts`)**: Scoped `policy.dailyPostLimit` and `brand.dailyPostLimit` enforcement inside `claim()` strictly to autonomous background publishes (`intent.policyRevision !== undefined`). Explicit owner-initiated publishes (UI, Atlas `"joyla"`, retries) now bypass daily limits while keeping `emergencyStop`, `ownerAtlas` channel/pause checks, target verification, duplicate publication prevention, active-worker lock, and `owner` audit logging intact.
- **Atlas auto-image generation & `"rasm bilan"` publish chaining (`backend/src/creative/draft-image.service.ts`, `backend/src/atlas/atlas.module.ts`, `atlas-tools.ts`, `atlas.prompt.ts`)**: Added optional `customPrompt` support on explicit owner `GENERATED` requests in `DraftImageService.prepare()` so `CloudflareImageProvider` (FLUX.1 [schnell]) runs even when a `VisualBriefRevision` is absent, still falling back to the local branded graphic (`renderLocal`) on failure/quota exhaustion with zero paid fallback. Imported `CreativeModule` into `AtlasModule`, added `generate_image` to `AtlasToolsService`, added `withImage?: boolean` to `publish_draft` (auto-generating + attaching `activeImageId` when missing and advancing to `appliedRevision` before publishing), and documented the chaining rule in `atlas.prompt.ts`.
- **Tests**: Added `backend/src/publishing/publishing.service.spec.ts` (3 cases verifying autonomous policy/brand daily limit enforcement vs owner-initiated bypass + audit log) and `backend/src/atlas/atlas-tools.spec.ts` (2 cases verifying `generate_image` and `publish_draft` with `withImage: true`). Added `DraftImageService` mock to `backend/src/atlas/atlas.service.spec.ts`.
- **Verification**: Python static checks (imports, whitespace, TS delimiter balance) and `git diff --check` passed. `npm run build:all`, `npm run lint`, `npm --prefix backend test -- --runInBand`, `npm --prefix backend run test:postgres`, `systemctl --user restart ai-os-v2.service`, and `curl http://127.0.0.1:32108/web-ready` must be run on the host terminal (`node`/`npm`/`psql`/`systemctl` unavailable in the confined snap shell).

## Atlas Canvas & prompt polish — 2026-12-18

- **No internal tool-name leaks (`backend/src/atlas/atlas.prompt.ts`)**: Instructed Atlas never to mention internal tool identifiers (`list_drafts`, `list_schedules`, `publishing_diagnostics`, etc.) in user-facing replies and to phrase actions in natural Uzbek instead.
- **Atlas Canvas UX (`src/features/atlas/AtlasExecutionCard.tsx`, `src/features/atlas/atlas.css`)**: Moved `Texnik tafsilotlar` JSON below `WorkflowCard` (collapsed by default). Replaced raw ICU `uz-UZ` date formatting (`2026 M12 18 21:00`) with an explicit Uzbek short-month formatter (`18-dek, 21:00`). Mapped workflow step keys (`editorial-plan`, `editorial-copy`, etc.) to natural Uzbek titles with emerald/cyan/amber/rose/slate status dots and tucked full English instructions inside a collapsed `Batafsil` `<details>`. Replaced the native `<progress>` bar with a `#7c5cff → #38bdf8` gradient progress bar. Fixed button hierarchy by moving task controls off `.prompt-proposal-actions` (so `Bekor qilish` uses a muted danger-outline style `rgba(239,68,68,0.35)` / `#f87171` instead of primary purple, and `Pauza` stays neutral secondary). Added a blurred translucent backdrop (`rgba(8, 9, 13, 0.55)`, `blur(4px)`) and deeper left shadow on `AtlasCanvasDrawer` at `<= 1100px`.
- **DEFERRED/503 surfacing & Uzbek status accuracy (`src/components/common/taskFeedback.ts`, `AtlasExecutionCard.tsx`, `atlas.css`, `atlas.prompt.ts`)**: Updated `taskStatus()` labels (`DEFERRED` → `Kechiktirildi (vaqtincha xato)`, `WAITING_DEPENDENCY` → `Oldingi bosqich kutilmoqda`), added `failureReasonBadge()` (e.g. `Gemini API band (503)` for `HTTP_503`, `AI limiti tugadi (429)` for `429`), auto-expanded `DEFERRED`/`FAILED`/`INTERRUPTED` step cards with a primary purple `Qayta urinish` (or `Davom etish` when paused) button alongside neutral `Pauza` and danger-outline `Bekor qilish`, formatted step dates as `18 dek, 21:00 · <timezone>`, localized remaining static English labels (`Media loyiha`, `Kutishda`, `Versiya`, `Studiya versiyasi`, `yangi element`), and added `create_workflow` to the forbidden tool-name examples in `atlas.prompt.ts`.
- **Verification**: Python static checks (imports, whitespace, CSS braces, TS/TSX delimiter balance) and `git diff --check` passed. `npm run lint`, `npm run build:all`, `npm --prefix backend test -- --runInBand`, and `systemctl --user restart ai-os-v2.service` must be run on the host terminal (`node`/`npm`/`systemctl` unavailable in the confined snap shell).

## Video Studio & Google Flow Reels quality, daily Inbox workflow, and UI polish — 2026-12-18

- **Strict Uzbek & marketing-agent quality (`backend/src/video/flow-prompts.ts`, `video.controller.ts`)**: Upgraded `daily-reel-idea` to return natural, idiomatic Uzbek `title`, `angle`, `coldOpenHook`, and `whyTrending` (plus backward-compatible `dailyConcept`) tailored for the TechTunez audience, alongside strategist-chosen `recommendedDurationSec` (`16 | 24 | 32 | 40`) and `recommendedHookStyle` (`cold_open | question | contrarian`). Cached per `OWNER_TIMEZONE` local date (clearing rejected promises), added `?refresh=1` force refresh with `avoidPreviousIdea` hint, and strengthened `flow-prompts` prompts so Uzbek narration/hooks/titles stay natural while Google Flow Veo (`flowPrompt`) and `musicPrompt` remain crisp cinematic English. Added `Logger.warn`/`Logger.error` upstream error logging, `parseModelJson()` for markdown-fenced JSON, one clean retry on invalid JSON or transient provider errors (skipping retry on `NO_ELIGIBLE_PROVIDER`, no Astra or unverified paid fallback), slightly more realistic Uzbek word-count bounds (`8–24` words per 8s clip, up to `7` words for hooks), and actionable Uzbek error messages.
- **Automatic daily Inbox workflow (`video.module.ts`, `operations.module.ts`, `scheduler.service.ts`, `src/features/inbox/InboxPage.tsx`)**: Persisted generated daily reel ideas to `OfficeInboxItem` (`dedupeKey: daily-reel-idea:YYYY-MM-DD`, `kind: opportunity`, `origin: Marketing Strategist`) and hydrated cold-start reads from the stored record. Added `FlowPromptsService.ensureMorningDailyIdea()` triggered in `SchedulerService` at/after `08:00` in `OWNER_TIMEZONE` (respecting `emergencyStop`/`officePaused` with a 30-minute retry backoff on failure). Added a one-click `Video studiyasida ochish` button navigating to `/#/studio/video` on matching Inbox items and detail views. No Prisma migration was needed; V1 and PostgreSQL data were untouched.
- **Video Studio UI & error visibility (`src/services/apiClient.ts`, `CreativeProjects.tsx`, `StudioFileInput.tsx`, `ReelsStudio.tsx`, `RealVideoRemixer.tsx`, `studio.css`)**: Allowed `apiClient.ts` to surface sanitized backend messages for `/api/video/flow-prompts` and `/api/video/daily-reel-idea` on `429`/`502`/`503`/`504`, and raised `flow-prompts` timeout to `150s` (`daily-reel-idea` to `120s`). Streamlined `/#/studio/video` into a 3-step studio: removed redundant `Videolar` and `Instagram Reels studiyasi (Google Flow)` headings in favor of a single segmented 2-mode pill switch (`Google Flow (AI Reels)` | `Real Video Remixer`), collapsed the legacy capabilities/upload/filter/projects block into a closed-by-default `Eski video loyihalari` `<details>` accordion at the bottom (auto-opening only when linked via `?project=` or `?sourceDraft=`), and structured `ReelsStudio` into `1-qadam · G‘oya` (1-click `Shu g‘oyadan 8s promptlar yaratish` auto-applying `recommendedDurationSec`/`recommendedHookStyle`, triggering generation immediately with spinner + smooth scroll, plus `Boshqa g‘oya` refresh and a compact `Yoki o‘z mavzuingiz` form with `8s/16s/24s/32s/48s` pills + `Ko‘proq` toggle for `40s/56s/64s`, auto-sizing `Mavzu` textarea, and `8s promptlarni yaratish`), `2-qadam · Google Flow Promptlari` (`Hammasini nusxalash`, Cold Open highlight, collapsible Style Anchor, wide per-clip cards with `Promptni nusxalash` and compact Uzbek voiceover, and side-by-side Music + ElevenLabs Voiceover cards), and `3-qadam · Montaj (FFmpeg)` with dark dashed `<StudioFileInput>` upload controls (also replacing native file inputs in `RealVideoRemixer.tsx`). Standardized card padding (`20px`), vertical gaps (`16px`), and `#1d1f28` / `#7c5cff` Atlas dark-mode borders.
- **Media compatibility & copy button (`backend/src/video/finish.ts`, `video.service.ts`, `remix-real-video.spec.ts`, `ReelsStudio.tsx`)**: Added `probeReelAudio()` requiring at least one `codec_type: 'audio'` stream while ignoring embedded cover-art streams (`attached_pic` / `mjpeg` / `png`), ignored `attached_pic` in `probeReelVideo()`, and passed `-vn` before MP3 inputs (`localMp3Input`) in `assembleReel`, `remixRealVideo`, and `dubClip`. Widened Flow MP4 clip duration validation in `assembleReel` from `7.5–10s` to `2–15s` (comfortably handling real `8.042667s` Google Flow clips while safely computing `clipLengths` and `hookStart`). Added `Logger.warn` logging of real FFmpeg/validation errors (including `stderr`) in `VideoService.assemble()` and `remix()`. Fixed the duplicate checkmark label (`Nusxalandi ✓` -> `Nusxalandi` alongside the `<Check />` icon) in `ReelsStudio.tsx`. Added 2 unit tests in `remix-real-video.spec.ts` covering `8.042667s` clips + `mjpeg` `attached_pic` MP3 and invalid duration / audio-less MP3 rejection.
- **CapCut-style dynamic Uzbek ASS subtitles (`captions-ass.ts`, `captions-ass.spec.ts`, `finish.ts`, `video.controller.ts`, `ReelsStudio.tsx`, `studio.css`)**: Added `captions-ass.ts` generating `1080×1920` ASS subtitles (`DejaVu Sans Bold`, size `66`, white text, `Outline: 6`, `Shadow: 2`, `Alignment: 2`, `MarginV: 420`) with 2–3 word punchy chunking (plus 1-word orphan rebalancing), pop-in animation (`\fscx92\fscy92\t(0,90,\fscx100\fscy100)`), and per-word highlight (`#FACC15` yellow default or `#A78BFA` purple). Wired optional `autoCaptions` (default `true` when `voiceName` is set) and `captionText` into `assembleReel()`: prefers local Whisper timestamps on the voice MP3 (25s timeout, `-l uz`) and cleanly falls back to proportional word timing via `ffprobe` duration, burning `ass=captions.ass` alongside any `hookTitle` inside `-filter_complex` and removing temp files in `finally`. Added the `Dinamik subtitrlar (CapCut uslubi)` checkbox inside Step 3 of `ReelsStudio.tsx` when voiceover is present, and 5 unit tests in `captions-ass.spec.ts`.
- **Cinematic B-roll prompts, FFmpeg hook title overlay, and ElevenLabs `uz` polish (`flow-prompts.ts`, `finish.ts`, `video.controller.ts`, `ReelsStudio.tsx`, `audio.service.ts`, `elevenlabs.service.ts`)**: Updated `daily-reel-idea` strategist prompt to ban micro-shortcut/UI-tutorial topics and require cinematic TechTunez storytelling topics (AI breakthroughs, tech facts, old-vs-new comparisons, future-of-work shifts, security/privacy) with a scroll-stopping Uzbek Cold Open hook (max 6 words). Updated `flow-prompts` cinematographer prompt for pure photorealistic B-roll / visual metaphor with zero browser/UI/screen/text/brand names, added `stripBrandNames()` to scrub `TechTunez`, `Creative Verification`, or the supplied `brand` from `flowPrompt`, and appended the strict no-text/no-UI negative guardrail to every clip. Added optional `hookTitle` to `assembleReel()` (wired via `POST /api/video/assemble` and `ReelsStudio.tsx`) rendered for `0–2.5s` via safe `drawtext` `textfile=hook.txt:expansion=none` (DejaVu Sans Bold, dark translucent pill, smooth `2.1–2.5s` fade-out, auto-wrapped to 2 lines). Passed `language_code: 'uz'` (included in cache key) from `AudioService.generateReelVoice()` and added known Uzbek voice names (`Mirzaev`, `Bekzod`, `Sardor`, `Jahongir`) to `UZBEK_RE` in `elevenlabs.service.ts`.
- **Legacy accordion polish (`CreativeProjects.tsx`, `studio.css`)**: Localized the `Eski video loyihalari` capability status to compact emerald badges (`FFmpeg tayyor`, `Whisper tayyor`) and `Archived` to `Arxivlangan`, styled `Video yoki audio qo‘shish` as a secondary toggle button (replacing the raw browser disclosure triangle), aligned the filter bar (`Loyiha nomi`, `Barcha platformalar`, `Arxivlangan`) into a uniform 36px-height flex row, and removed the double-nested border around `.studio-library` so each video project renders as a single crisp card with title and platform/language/type pills.
- **Session persistence (`ReelsStudio.tsx`, `studio.css`)**: Persisted active Reels Studio session state in `localStorage` under `ai-os-reels-studio-v1` (with safe `try/catch` and schema/filename validation) covering `topic`, `durationSec`, `aspectRatio`, `hookStyle`, `moreDurations`, `pack`, `voiceoverText`, `voiceFilename`, `musicFilename`, `assembledReel` (with `previewUrl`), `selectedVoiceId`, and `caption`. Validated restored `voiceFilename`/`musicFilename`/`assembledReel` via `HEAD` on mount and cleared only individual `404` items without losing the rest of the session. Added a subtle `Yangi Reel (tozalash)` button whenever a saved `pack` or `assembledReel` exists, and a restored-session hint in Step 3 noting that raw MP4 file selections must be re-picked.
- **Inline Reel preview, Instagram publish confirmation, ElevenLabs voice selector, and hook dedupe (`video.service.ts`, `video.controller.ts`, `video.dto.ts`, `video.module.ts`, `finish.ts`, `elevenlabs.service.ts`, `flow-prompts.ts`, `apiClient.ts`, `ReelsStudio.tsx`, `studio.css`)**: Added `POST /api/video/reels/publish` (`PublishReelDto`) importing `PublishingModule`, strictly validating `storage/videos/output/*.mp4` via `reelOutputPath()` + `lstat` (no traversal/symlinks), gating on `ENABLE_ZERNIO_PUBLISHING=true` and `emergencyStop`, and uploading/publishing via `InstagramService.uploadMedia()` + `publishMedia()` (only on explicit owner click; surfaced `403/404/502/503` error messages in `apiClient.ts`). Added `GET /api/video/voiceover/voices` (calling `https://api.elevenlabs.io/v1/voices`, returning `[{ voiceId, name, language, labels, isUzbek }]` sorted Uzbek → cloned/owner → multilingual → alphabetical) and `defaultVoiceId` on `/api/video/voiceover/status`. Added `buildFullVoiceover()` in `flow-prompts.ts` to skip prepending `coldOpenHook` when the first clip already starts with the normalized hook. In `ReelsStudio.tsx`, added the inline 9:16 `<video controls playsInline>` preview + `"Tayyor Reelni Instagram'ga yuklansinmi?"` editable-caption confirmation card inside Step 3, and the `Ovoz` dropdown persisted in `localStorage` (`aios.reels.voiceId`) inside the ElevenLabs card.
- **Tests**: Expanded `backend/src/video/flow-prompts.spec.ts` to 8 cases (adding `coldOpenHook` deduplication), expanded `backend/src/video/elevenlabs.service.spec.ts` (adding voice sorting & `/v1/voices` mapping), and added `backend/src/video/video.service.spec.ts` (4 test blocks / 8 cases covering `publishReel` filename validation, `ENABLE_ZERNIO_PUBLISHING`/`emergencyStop` guards, missing/symlink rejection, and happy-path upload+publish). Scoped `TELEGRAM_OWNER_CHAT_ID = '777'` (restored in `finally`) in the two `business_connection` / `business_message` tests in `backend/src/community/telegram-community.service.spec.ts`.
- **Verification**: Python static checks (imports, whitespace, CSS braces, TS/TSX delimiter balance, no leftover native file inputs across 12 touched files) and `git diff --check` passed. `npm run build:all`, `npm run lint`, `npm --prefix backend test -- --runInBand`, `npm --prefix backend run test:postgres`, and `systemctl --user restart ai-os-v2.service` could not run here because `node`, `npm`, `psql`, and `systemctl` are unavailable in the confined snap shell; run them on the host terminal.

## Kanallar & O‘sish tahlili dark-mode UI upgrades — 2026-12-18

- **Kanallar (`#/channels`)**: Extended `src/features/platforms/useChannelSetup.ts` with `Promise.allSettled` fetching `/api/publishing/telegram/status`, `/api/community/telegram`, `/api/community/instagram`, and `/api/publishing/diagnostics` alongside targets, policy, and brands so a single failing call never breaks the page. Upgraded `ChannelsPage.tsx` and `channels.css` to the dark-mode palette (`#121318` / `#171820` / `#1d1f28`, `#7c5cff`, emerald active indicators) with a 3-card top KPI strip (`Faol kanallar`, `Bugungi nashrlar`, `Avtomatik rejim`), 2 side-by-side platform cards featuring human-friendly details, subtle copyable ID pills, live feature chips (`Avto-post`, `Discussion`, `Bot DM`, `Secretary Mode` / `Post/Reels`, `Izohlar`), single horizontal action rows (`Boshqarish →`, `Holat`, `Izohlar`), and a bottom `Avtomatik nashr va diagnostika` banner.
- **O‘sish tahlili (`#/growth`)**: Updated `AnalyticsTabs.tsx` to segmented pills (`Samaradorlik` / `Bozor tahlili`), added `90` days support in `growth.types.ts`, `backend/src/intelligence/intelligence.controller.ts`, and `backend/src/intelligence/intelligence.service.ts` (`7 | 30 | 90`), and upgraded `GrowthPage.tsx` and `growth.css` with consistent Uzbek UI, `Atlas tahlili` header pill, single horizontal filter bar (`Barcha brendlar`, platform, `7/30/90 kun`, topic search, format), 4 KPI summary cards (`Jami nashrlar`, `Ko‘rishlar`, `Reaksiyalar`, `Izohlar`) computed strictly from loaded posts, dismissible zero-measured info notice, and a readable `Nashrlar samaradorligi` table with wide `Nashr mavzusi` column (`min-width: 280px`, `42%`, 2-line clamp) and compact right-aligned metric columns. Preserved all existing routes, forms, and Market Intelligence integration.
- **Verification**: Python static import/whitespace check and `git diff --check` passed. `npm run lint`, `npm run build:all`, `npm --prefix backend test -- --runInBand`, and `systemctl --user restart ai-os-v2.service` must be run on the host terminal (since `node`/`npm`/`systemctl` are unavailable in the snap shell).

## External Telegram group approval & Secretary Mode owner lock — 2026-12-18

- **Schema & migration**: Added `TelegramApprovedChat` (`chatId`, `title`, `chatType`, `addedBy`, `status`, timestamps) to `backend/prisma/schema.prisma` and additive migration `backend/prisma/migrations/20261218153000_telegram_approved_chats/migration.sql` (`CREATE TABLE IF NOT EXISTS`).
- **Telegram service**: Extended `TelegramUpdate` with `my_chat_member` and `callback_query`, updated `getUpdates()` `allowed_updates` to include `my_chat_member` and `callback_query`, allowed `answerCallbackQuery` and `editMessageText` in `request()`, and added `sendInlineKeyboard()`, `answerCallbackQuery()`, and `editMessageText()`.
- **Owner lock & approval flow**: Locked `handleBusinessConnection()` and `ingestBusinessMessage()` strictly to `TELEGRAM_OWNER_CHAT_ID` when configured (non-owner connections/messages are ignored). Added `handleMyChatMember()` (creates `PENDING` `TelegramApprovedChat` for non-linked groups/supergroups and sends `✅ Ha, ruxsat berish` / `❌ Yo‘q, jim tursin` inline buttons to the owner) and `handleCallbackQuery()` (strictly verifies owner ID, updates `APPROVED`/`DENIED`, answers callback, and edits the prompt message). Wired both into `tick()` and `pollOwnerMenuOnly()`.
- **Approved external groups**: Updated `ingest()` to queue replies in `APPROVED` external groups (replying to automatic forward, bot, or known message) as `scope: 'external_group'` while silently ignoring `PENDING`/`DENIED`/unknown groups (0 tokens). Updated `process()` and `deliver()` to re-verify `APPROVED` status, skip `botMenu`, use a concise neutral community-assistant prompt without pitching the brand, and deliver via `replyToMessage()`.
- **Tests**: Added 4 unit tests in `backend/src/community/telegram-community.service.spec.ts` (18 cases total) covering `my_chat_member` pending prompt, owner-only `callback_query` approval, `APPROVED` vs `PENDING`/`DENIED` ingestion, and non-owner `business_connection` rejection. V1 and PostgreSQL data were untouched.
- **Verification**: Python static import/whitespace check and `git diff --check` passed. `pg_dump` backup, `prisma migrate deploy`, `npm --prefix backend test -- --runInBand`, `npm run lint`, `npm run build:all`, `npm --prefix backend run test:postgres`, and restarting `ai-os-v2.service` must be run on the host terminal.

## Telegram Secretary Mode (Business Bot API) — 2026-12-18

- **Schema & additive migration**: Added `secretaryMode`, `businessConnectionId`, `businessOwnerId`, and `businessCanReply` to `TelegramCommunityConfig`, and `businessConnectionId` to `TelegramCommunityMessage` in `backend/prisma/schema.prisma`. Added non-destructive migration `backend/prisma/migrations/20261218140000_telegram_secretary_mode/migration.sql` using `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`.
- **Telegram Business Bot API**: Updated `backend/src/publishing/telegram.service.ts` with `TelegramBusinessConnection`, extended `TelegramIncoming` (`business_connection_id`) and `TelegramUpdate` (`business_connection`, `business_message`), updated `getUpdates()` `allowed_updates` to `['message', 'business_connection', 'business_message']`, added `getBusinessConnection()`, and updated `replyToMessage()` to accept an optional `businessConnectionId` (sending `business_connection_id`, omitting `reply_markup` keyboards in personal chats, and keeping `allow_sending_without_reply: true`).
- **Secretary Mode worker & takeover guard**: Updated `backend/src/community/telegram-community.service.ts` to accept optional `secretaryMode` in `update()` (allowing the worker to run when `privateDM`, `secretaryMode`, or `enabled` with `linkedDiscussion` is active). Handled `business_connection` updates in both `tick()` and `pollOwnerMenuOnly()` to persist connection ID, owner ID, and `canReply`. Handled `business_message` updates with lazy `getBusinessConnection()` verification when owner/connection ID is missing or changed, an in-memory 30-minute `manualTakeoverUntil` guard whenever `from.id === businessOwnerId` (never queuing/replying to owner messages and pausing the bot in that chat for 30 minutes), natural AI assistant/secretary prompting for `scope: 'business'` (skipping `botMenu.handle()`), escalation of partnerships/financial commitments/sensitive/uncertain items to Atlas Inbox, and `business_connection_id` delivery with no keyboard. Confirmed `recordAudienceQuestion()` filters `scope: 'discussion'` so personal chats are excluded from audience learning.
- **Controller & UI**: Added optional boolean `secretaryMode` to `CommunitySettingsDto` in `backend/src/community/telegram-community.controller.ts` and added the "Shaxsiy Telegram chatlar (Secretary Mode)" toggle plus live connection status indicator in `src/features/system/TelegramCommunityPanel.tsx` (also keeping worker status active when `secretaryMode` is enabled).
- **Secretary Mode quick replies, deduplication, and prefix**: Added `backend/src/community/secretary-quick-replies.ts` (`formatSecretaryReply`, `normalizeQuickReplyText`, `matchSecretaryQuickReply` for short standalone messages <= 45 chars, including expanded how-are-you variants and combined greeting + how-are-you phrases). Updated `TelegramCommunityService.process()` for `scope === 'business'` to use a dedicated personal-assistant prompt for Nurbek (1–2 warm, concise sentences matching sen/siz, never pitching the brand unless explicitly asked), ignore duplicate messages from the same sender within 5 minutes (`provider: 'default-rule'`, 0 tokens), return instant prefixed quick replies without calling `ModelRouterService`, and prefix all AI replies with `"AI yordamchi: "` without duplication. Added unit tests in `backend/src/community/telegram-community.service.spec.ts` (now 14 cases total, including escalation holding-reply + `REVIEW`/Inbox recording).
- **Tests**: Added 4 unit tests in `backend/src/community/telegram-community.service.spec.ts` covering `business_connection` persistence, incoming `business_message` queuing/replying with `business_connection_id` and no keyboard, owner outgoing `business_message` triggering the 30-minute manual takeover pause, and skipping when `secretaryMode` or `businessCanReply` is false. V1 and PostgreSQL data were untouched.
- **Verification**: Python static import/whitespace check on all 7 touched files and `git diff --check` passed. `node`, `npm`, `psql`, and `systemctl` are unavailable in this confined snap shell, so taking a `pg_dump` backup, running `prisma migrate deploy`, `npm --prefix backend test -- --runInBand`, `npm run lint`, `npm run build:all`, `npm --prefix backend run test:postgres`, and restarting `ai-os-v2.service` must be run on the host terminal.

## Same-day catch-up auto-publishing and Atlas AI assistant upgrade — 2026-12-18

- **Same-day catch-up auto-publishing**:
  - Updated `backend/src/publishing/draft-eligibility.ts` to replace the 60-minute expiry cutoff with `MIN_PUBLISH_SPACING_MS` (20 minutes) and `isTransientNetworkError()` (detecting `ServiceUnavailableException` and transient codes/messages such as `EAI_AGAIN`, `ENOTFOUND`, `ETIMEDOUT`, `fetch failed`, while excluding permanent configuration errors).
  - Updated `backend/src/orchestration/content-production.service.ts` so `automaticHold` uses `!!config.ownerReview || !!opportunity?.urgent || hasCriticalRisk(opportunity?.risks)`.
  - Updated `backend/src/operations/scheduled-publication.service.ts` so any scheduled slot for today (`localDay(now, 0, timezone)`) with `scheduledAt <= now` stays eligible for same-day catch-up when the laptop wakes up or reconnects, while previous-day `WAITING` slots expire to `SKIPPED` so old days are never published. Added per-platform 20-minute spacing checks against the latest `PUBLISHED` `Publication.publishedAt` (plus in-tick caching) to prevent flooding, and kept slots in `WAITING` without inbox spam when publish fails with a transient network error.
  - Updated `PublishingService.diagnostics()` to report `sameDayCatchUp: true`, `minPublishSpacingMinutes: 20`, and all of today's slots without a 60-minute cutoff.
- **Atlas AI assistant upgrade (backend + frontend)**:
  - Upgraded the Atlas UI to a Hybrid (A + B) dark-mode workspace (`#111217` / `#16171e` / `#1e202a` / `#7c5cff`): 52px sticky minimal header bar in `AtlasPage.tsx` with pill `<AtlasModelSelector />` on the left and compact `Jamoa faoliyati`, `Promptlar`, and `Canvas` pills on the right; borderless Markdown assistant replies with Copy (`Nusxalandi`) and Regenerate actions, collapsible tool-step pills, compact `"Canvas’da ochish →"` execution trigger cards, 4 empty-state starter chips, and a floating rounded composer with Stop/Send button in `AtlasCommandPanel.tsx`; and a new animated right-side split/slide-over `AtlasCanvasDrawer.tsx` (~40% desktop width, overlay with backdrop below 1100px, auto-opening on new workflow/draft executions). Extracted `executionMeta.ts` and avoided synchronous `setState` in `useEffect` for clean React ESLint compliance.
  - Updated `backend/src/atlas/atlas.service.ts` and `atlas.prompt.ts` to support batched multi-tool JSON arrays (up to 4 tool calls per step), markdown-fenced JSON, surrounding text around JSON, and NDJSON tool calls, with a hard safety net + single strict plain-Uzbek recovery pass so raw `"type": "tool_call"` JSON never leaks into saved or displayed assistant replies. Added 2 unit tests in `backend/src/atlas/atlas.service.spec.ts` (4 cases total).
  - Replaced the rigid 2-call `ai-intent.ts` router in `backend/src/atlas/atlas.service.ts` with a unified single-pass Atlas agent loop (up to 3 structured tool-call steps per turn + final grounded Markdown reply) backed by the new `AtlasToolsService` (`backend/src/atlas/atlas-tools.ts`, 17 tools covering drafts, editing, scheduling, publishing, diagnostics, history, workflows, agents, system status, providers/quota, inbox, research, studio projects, and approval-gated automation controls). Preserved deterministic 0-LLM-call `executeOwner()` handling for exact commands and `Emergency stop`.
  - Updated `backend/src/atlas/atlas.prompt.ts` with `buildAtlasAgentSystemPrompt()`, increased conversation history window from `take: 6` to `take: 16` turns (with 1500/2000-char truncation), replaced the global `busy` flag with a per-conversation lock `Map` with 3-minute timeout cleanup, and added `POST /api/atlas/stream` SSE endpoint in `backend/src/atlas/atlas.controller.ts` emitting `thinking`, `tool_call`, `tool_result`, `delta`, `done`, and `error` events.
  - Redesigned `src/features/atlas/AtlasPage.tsx` into a full-height chat workspace with compact top-bar drawer toggles for "Jamoa faoliyati" and "Promptlar". Removed `max-height: 60vh` in `src/features/atlas/atlas.css`.
  - Added `src/features/atlas/AtlasModelSelector.tsx` (`Auto (Gemini → GPT)`, `Gemini`, `GPT`) wired into `CommandComposer`, added XSS-safe `src/features/atlas/SafeMarkdown.tsx` (headings, bold/italic, lists, inline code, fenced code blocks with copy button, zero raw HTML), updated `src/services/atlasApi.ts` with `streamAtlasPlan()`, connected `src/features/atlas/AtlasCommandPanel.tsx` to `/api/atlas/stream` with live tool status chips and empty-state-only starter chips, and upgraded `src/features/atlas/AtlasExecutionCard.tsx` with human-readable cards (diagnostics, draft previews, schedules, publication receipts) hiding raw `JSON.stringify` under collapsed "Texnik tafsilotlar" toggles.
- **Tests**: Updated `backend/src/operations/scheduled-publication.service.spec.ts` (5 cases covering 4-hour same-day catch-up, 20-minute spacing, transient network failure retry, previous-day expiry, and risk/network classifiers), added `backend/src/atlas/atlas.service.spec.ts` (2 cases covering tool-loop SSE streaming + `take: 16` history and per-conversation concurrent locks), and updated `backend/test/app.e2e.cjs` slot-expiry check to next day (`2026-12-19 00:10`). No Prisma migration was needed; V1 and PostgreSQL data were untouched.
- **Verification**: Python static import/whitespace/`SLOT_GRACE_WINDOW_MS` check on all 19 touched files and `git diff --check` passed. `npm run build:all`, `npm --prefix backend test -- --runInBand`, `npm run lint`, `npm --prefix backend run test:postgres`, and `systemctl --user restart ai-os-v2.service` remain blocked in this confined `antigravity-cli` snap shell because `node`, `npm`, `psql`, and `systemctl` are unavailable/denied; they must be run on the host terminal.

## Auto-publishing, Telegram bot reliability, and model router fallback fixes — 2026-12-18

- **Auto-publishing pipeline**: Added shared draft eligibility helpers (`backend/src/publishing/draft-eligibility.ts`). Removed `copyRevision = 1` disqualification in `ScheduledPublicationService`, `PublishingService.authorizeAutomaticDraft`, `AutomaticCreativeService`, and `DraftImageService.assertAutomaticImage`. Relaxed SQL filters to allow standalone/evergreen drafts without `productionTaskId` or `opportunityId` (preferring workflow-linked completed drafts first), allow unheld drafts without `sourceUrls`, and only block critical/high-risk or urgent opportunities instead of any non-empty `risks` array. Resolved the media deadlock so `AutomaticCreativeService` and `DraftImageService` fall back to rendering local branded graphics for `ai-image`, `source-image`, or missing media recommendations (still gating `carousel`, `video`, and `reels` on Studio renders), and added autonomous Telegram text-only fallback when `policy.setupAllowTextOnly` is enabled (including in `PublishingService` and `PublicationMediaService`). Expanded the slot grace window from 15 to 60 minutes, keeping unready slots `WAITING` for retry until expiration before marking `SKIPPED`. Replaced swallowed errors with `Logger.error` and concrete failure reasons in `OfficeInboxItem.message`. Added `GET /api/publishing/diagnostics` and surfaced blocker status, ready-draft counts, and upcoming slots in `AutomationSettings`.
- **Telegram bot reliability**: Added `TelegramService.deleteWebhook(dropPendingUpdates = false)` and called it once in `TelegramCommunityService.onApplicationBootstrap()` before polling. Preserved Telegram API `error_code` and `description` (with token redaction) in `TelegramService.request()` and surfaced real error text in `TelegramCommunityService.lastError` and delivery review items. Decoupled Private DM bot mode (`privateDM`) from Discussion Group auto-reply mode (`enabled`) in `TelegramCommunityService` and `TelegramCommunityPanel` so DMs work without a linked discussion group or channel target, and avoided calling `telegram.status()` when discussion auto-reply is off. Changed `replyToMessage()` to use `allow_sending_without_reply: true` and handled channel-check errors gracefully in the owner fallback menu.
- **Model router fallback**: Updated `ModelRouterService.generateInternal()` to log unexpected provider exceptions, mark `PROVIDER_UNAVAILABLE` (applying the 5-minute cooldown to non-Gemini providers), and continue to the next eligible provider in `order` while preserving funding/eligibility checks and strict explicit-provider selection.
- **Tests**: Added `backend/src/operations/scheduled-publication.service.spec.ts` (4 cases), expanded `backend/src/community/telegram-community.service.spec.ts` (+4 cases), updated `backend/src/model-router/model-router.service.spec.ts` (+1 net case), and updated the slot-expiration assertion in `backend/test/app.e2e.cjs`. No Prisma migration was required; PostgreSQL data and V1 were untouched.
- **Verification**: `git diff --check` and a Python static import/whitespace check on all 17 modified/created files passed. `npm run build:all`, `npm --prefix backend test -- --runInBand`, `npm run lint`, `npm --prefix backend run test:postgres`, and restarting `ai-os-v2.service` are **pending / blocked in this shell** because `node`, `npm`, `psql`, and `systemctl` are unavailable/denied inside the confined `antigravity-cli` snap environment. The currently running backend at `http://127.0.0.1:32108/web-ready` returned `ready` (uptime 8540s, prior build); `/api/publishing/diagnostics` returns `404` until rebuilt and restarted on the host.

## Dead code cleanup and mandatory lint — 2026-12-18

- Removed the requested zero-byte frontend files, unreferenced frontend modules, empty feature folders, Electron `desktop` directory, and obsolete `AI-OS-V2-Documentation` copy. Updated root `AGENTS.md` with mandatory verification rules. Removed the legacy Electron external-link bridge after its type declaration disappeared with the desktop cleanup; external HTTPS links remain ordinary safe browser links.
- `npm run lint` passed with 0 errors; `npm run build:all` passed; backend tests passed (28 suites, 97 tests); `git diff --check` passed. PostgreSQL integration and browser checks were skipped because no database, security or workflow behavior changed. V1 was untouched.

## Global and feature CSS polish — 2026-12-18

- Added consistent keyboard focus, input hover, and scrollbar styling globally, plus card and mobile polish for Atlas, Planner, Agents, and Studio project fieldsets. Fixed GPT account service injection to use a named DatabaseService alias so Jest can load the service without importing Nest Config ESM at test startup.
- `npm run build:all`, `npm --prefix backend test -- --runInBand` (28 suites, 97 tests), and `git diff --check` passed. PostgreSQL integration and browser checks were skipped. V1 was untouched.

## Atlas AI intent routing — 2026-12-18

- Replaced Atlas instructions with owner-specific, truthful operating rules and Gemini/GPT quota boundaries. Added a strict JSON intent router that maps natural Uzbek/English requests to canonical owner commands; parsed commands execute through `AtlasCommandService` and retain its existing authorization, emergency-stop and publication guards. Router failure or non-command output falls back to normal Atlas chat.
- Gemini model name present in the checked `.env`: `models/gemini-3.1-flash-lite`. `npm run build:backend` and `git diff --check` passed. Tests were skipped as requested. V1 was untouched.

## Atlas quota guidance and natural post schedule parsing — 2026-12-18

- Clarified Atlas quota guidance: Gemini may use verified local free-tier reservations up to 100%, while the 50% personal reserve target applies only to GPT. Atlas now grounds scheduler, permission and automatic publishing claims in runtime data and gives exact supported command formats when parsing fails. Added Uzbek clock and relative-minute post schedule parsing; invalid or elapsed times clarify and existing backend guards remain active.
- `npm run build:backend`, `npm --prefix backend test -- owner-intent.spec.ts --runInBand` (4 tests) and `git diff --check` passed. Broader tests were skipped for this scoped prompt/parser change. V1 was untouched.

## GPT consent persistence, webhook port and schedule budget — 2026-12-18

- Auto model routing order for all agents remains `['gemini', 'gpt']` (Gemini uses the full local budget; Astra is blocked). GPT usage consent now persists in `ModelRoutingPolicy` and is restored only for the same connected profile with sharing enabled. Zernio webhook accepts `ZERNIO_WEBHOOK_PORT` and remains bound to `127.0.0.1`. Fixed research capacity when `postSlots === 0` and configured budget is positive.
- Validated a custom-format PostgreSQL backup before additive migration `20261218110000_gpt_consent_persistence`; migration deploy and Prisma client generation passed. Build, backend tests and PostgreSQL tests are pending. V1 was untouched.

## Atlas chat layout and Creative artifact card — 2026-12-18

- Centered Atlas conversation in its own scroll area, simplified the composer with an auto-growing textarea, and displayed Creative project results as linked artifact cards with expandable details. Humanized the stored `show creative project` command in chat while preserving the backend request and result. Kept the existing theme and shell scrolling rules scoped to Atlas, and did not add an inactive attachment button.
- Frontend TypeScript/Vite build and `git diff --check` passed. Backend, PostgreSQL and Chromium checks were skipped for this frontend-only layout change. V1 was untouched.

## Terminal build and launch — 2026-12-18

- `npm run build:all` passed. Restarted V2 from the terminal with `PORT=32108 npm run start:web`. The frontend returned HTTP 200 and `/web-ready` returned ready. Tests and migrations were skipped for this build-and-launch task.

## Workspace frontend and live Chromium verification — 2026-12-18

- Localized primary navigation and added a narrow-screen drawer, global search, keyboard and outside-click dismissal, and persisted light/dark preferences. Atlas shows backend stage progress and links to saved results. Activity and prompt panels load on demand.
- Content Studio separates drafts, publication slots and publication history. Added Telegram/Instagram live copy previews, version-aware browser recovery for post text, visual prompts, carousel slides and video timelines, and an asset picker for linked project images. Virtual Office lists persisted assignments and model receipts alongside live request counts. Agent profiles open real run output and errors. Settings groups channel links, BotFather guidance and provider limits. GPT account quota and pending inference model IDs are displayed as unavailable when the backend does not report them.
- Chromium checked 17 routes and views at 1440px and 390px with no horizontal page overflow in the tested states. Verified theme and provider tab reload, search backdrop and dropdown dismissal, project navigation, both post previews, and recovery of an unsaved post, visual prompt, slide and video cut. Saved a change to a held verification draft, confirmed it via API and restored its original text. An Atlas command queued a real local carousel export and the task reached completion in the UI. Verified media playback, office roster and agent profile against the V2 backend. Verification drafts have zero publications.
- Frontend build, 14 targeted regression tests and `git diff --check` passed. Backend code, migrations, provider configuration and V1 were outside the change. Full backend/PostgreSQL regression and live publish were skipped for the frontend-only change.

## Creative Studio and Media Engine — 2026-12-18

- Added independent Telegram and Instagram recurring slots in Setup, Settings and Calendar. Each slot uses its channel target, and the existing publication limits, owner holds, evidence checks, blackout windows and emergency stop still apply. Legacy primary schedules carry forward until edited. Settings manages competitor and local sources through the existing validated research registry.
- Persisted editorial media recommendations and linked them to Studio. Telegram can retain text-only delivery, and Instagram uses the publisher preflight. Image Studio uses Brand DNA for local graphics and preserves copy across media failures. Carousel projects can queue their plan when created, and Atlas can create a carousel from a topic or a carousel/video from a draft. MP3, WAV and M4A imports use FFmpeg to create an editable waveform video. Added optional cold-open cues and configured local multilingual Whisper in V2; Gemini speech and ElevenLabs were skipped.
- Real V2 verification used free Gemini 3.5 Flash Lite for held drafts. Telegram text draft `368b22b8-4689-4385-8122-430dc6704447` passed preflight. A separate automatic run selected text. Instagram draft `0b971d63-e2ef-408b-83b2-17c3f84a7731` rendered a 1080×1350 Brand DNA graphic, passed preflight and accepted an owner upload as the replacement while retaining copy. A structured visual brief and regenerated prompt passed Atlas review, and a manual prompt revision persisted. The live capability probe showed no eligible AI image provider. Atlas carousel `857cec71-629e-4550-a5fd-63b62b8a8d43` produced four PNGs and passed Instagram preflight after attachment. Its first review deferred on HTTP 503 and passed on retry. Video project `0a58a7b9-a975-48ff-8002-b71bbb80719a` imported an original podcast audio sample, generated highlights and Uzbek translations, and exported an 8.244-second 1080×1920 H.264/AAC MP4 with subtitles. A second 10.914-second export added a source cold open and Uzbek hook. Local Whisper produced two timed cues after handling a zero-duration word split returned by whisper.cpp. Chromium checked text persistence, the image preview, Settings controls and video preview. PostgreSQL showed zero publications for the verification drafts.
- Validated a manual PostgreSQL backup before deploying additive migration `20261218100000_channel_schedules`. Both builds, 95 backend tests and 30 isolated PostgreSQL integration tests passed. Integration tests exercised the existing research-to-draft and publishing checks, independent slot claims without duplicates, copy retention on render failure and real local carousel and podcast exports. V2 restarted on port 32108 with its saved publication and provider policies. Verification used process-level publication flags and created zero publications. Live source-image rights review, paid image requests and cloud speech calls were skipped. V1 was untouched.

## Task and scope aware agent memory — 2026-12-17

- Added Unicode-aware memory terms and relevance/freshness/scope scoring. Retrieval now keeps up to six scoped preferences, ranks a bounded pool of topical and recent memories, and returns at most 12 total. Added ranking unit tests; no schema or endpoint changes.
- `npm run build:all` passed; backend tests passed (25 suites, 78 tests), including three memory ranking cases. `git diff --check` passed. No migration or API changes were needed.

## Gemini speech tools for Video Studio — 2026-12-17

- Added opt-in Gemini Interactions API transcription with explicit audio consent, a five-minute pilot limit, validated word timestamps, local Whisper unchanged, and task-based routing for translation/highlights/storyboarding. Added opt-in cached TTS voice generation with revision checks, local MP3 conversion and owner voice-rights review. Both Google flags remain false.
- `npm run build:all`, backend tests (24 suites, 75 tests), FFmpeg/FFprobe checks and `git diff --check` passed. Both provider flags remain false; no Google API request, migration or service restart was performed.

## Public research AI cache and embeddings — 2026-12-17

- Added expiring PostgreSQL cache records for public-article Decisions and model-specific embeddings, cooldown tracking on embedding/decision 429s, and research workflow enrichment for up to five articles. Similarity compares only vectors from the same embedding model; off-topic items are retained for editorial review. Google Decisions and Embeddings remain disabled in `.env` pending project verification.
- `npm run build:all` passed; backend tests passed (24 suites, 75 tests), including after migration. Validated a fresh PostgreSQL backup, applied `20261217240000_public_research_ai_cache`, and confirmed Prisma status is up to date. Restarted `ai-os-v2`; `/web-ready` reports the new schema. Google Decisions and Embeddings remain disabled; no Google API calls were made.

## Persistent Google model quotas — 2026-12-17

- Added per-model PostgreSQL RPM/TPM/RPD reservations with a Pacific-day reset and the 50% local automation budget. Gemini counts input tokens before reservation; ambiguous failures do not refund reservations. Added a usage endpoint and an optional public-article Decision service/policy, with no workflow integration and `ENABLE_GOOGLE_DECISIONS=false` by default.
- `npm run build:all` passed; backend suite passed (23 suites, 71 tests) after mocking the quota database dependency in the Gemini adapter test. Verified a fresh database backup at `/home/nurbek/ai-os-backups/ai-os-v2-manual-2026-12-17T16-41-46-952Z-4c68db33-ecbf-4ec7-8455-c6ecbfb3a4b1.dump`, applied `20261217230000_google_model_quota`, and confirmed migration status is up to date. Restarted `ai-os-v2`; service is active and `/web-ready` reports the new schema. No Gemini inference or Decision API call was made. Updated [Model Router](features/model-router.md) and [Configuration Inventory](CONFIGURATION.md).

## Telegram channel setup UX — 2026-12-17

- Telegram target setup now accepts numeric IDs, `@username`, public channel URLs and private post URLs, verifies bot admin/post permission, and persists Telegram's canonical channel ID without changing the existing transaction safety checks. Added a bot-identity endpoint and frontend bot-add, channel-verify and private-link guidance; bot tokens remain backend-only.
- `npm run build:all` passed and `ai-os-v2` was restarted and confirmed active. Live Telegram verification and posting were not run.

## Setup multi-choice fields — 2026-12-17

- Added a reusable multi-select component with custom values and item/length limits for setup topics, audience and tone. Empty TechTunez fields now start with suggested values while existing Brand DNA is preserved. Setup build passed and `ai-os-v2` was restarted and confirmed active. Backend tests were not run for this frontend-only change.

## Brand setup editor — 2026-12-17

- Made topic, audience and tone choices searchable and expandable. Added selectable brand goals and editorial preferences backed by the existing rules field, plus a live local Brand Preview and backend-aligned field limits. Empty TechTunez rules now receive recommended goals; existing non-empty rules are retained.
- `npm run build` passed. Browser interaction and backend tests were skipped. No database migration was needed. Updated [Brand DNA](features/brand-dna.md).

## Setup choice dismissal — 2026-12-17

- Setup choice menus now close on outside pointer interaction or Escape and clear the active search query.
- `npm run build` and `git diff --check` passed. Browser interaction was skipped.

## Task based model registry — 2026-12-17

- Added central Gemini/GPT task routes and allowlists, explicit task labels across Atlas, community, workflow, meeting and agent runtime calls, verified-token reporting, Gemini usage counts, and Gemma short-text-only handling. GPT model discovery, assignment and inference now require the configured allowlist and block Astra. Removed the old persisted global provider order from inference; the settings page now reads the task registry and the legacy PATCH endpoint rejects writes.
- `npm run build:all` and backend tests passed (23 suites, 71 tests). GPT and Gemini model-list endpoints returned 401 without owner authentication; no model IDs were guessed or written to environment configuration. Live inference and provider checks were skipped. Updated [Model Router](features/model-router.md).

## Standard and priority model routing — 2026-12-17

- New routing policies default to Gemini then ChatGPT; Atlas and Content Strategist AUTO calls use ChatGPT then Gemini. Removed subscription-based provider reordering, preserved pinned provider choices, and allowed Gemini to try configured eligible model IDs only when provider fallback is permitted. Existing database policy is unchanged. Routing settings now distinguish priority agents from daily team routing.
- `npm run build:all` and backend tests passed (23 suites, 71 tests). The Gemini eligible-model endpoint returned 401 because owner authentication is required, so live model availability was not verified. No database updates, provider requests or migrations were performed. Updated [Model Router](features/model-router.md).

## Editorial media selection and setup presentation — 2026-12-17

- Added media-selection criteria for Content Strategist, limited Telegram text-only publishing to explicitly permitted opportunities marked `text`, and prevented carousel/video/reels suggestions from being treated as ready by generic single-image automation. Setup now hides workspace navigation until Start. The existing setup pause gates and centralized cached-research behavior from step 35 were already present.
- `npm run build:all` and backend tests passed (23 suites, 71 tests). Stopped V2 and created a validated manual backup in `/home/nurbek/ai-os-backups`; deployed migrations `20261217190000_smart_onboarding`, `20261217200000_setup_schedule`, `20261217210000_smart_publishing`, and `20261217220000_automatic_creative`. Prisma reports the database up to date. Restarted V2 with `ENABLE_LOCAL_SCHEDULER=false` and `ENABLE_AUTONOMOUS_PUBLISHING=false`; service is active and `/web-ready` reports schema `20261217220000_automatic_creative`. Authenticated `/api/setup` confirmed `completed=false`, `paused=true`, research interval 4 and no saved channels. No channel publication or live provider operation was run.

## Automatic local creative preparation — 2026-12-17

- Added the setup `autoRender` setting, eligibility checks around both image reservation and application, a one-draft-per-cycle local renderer, and the scheduler integration. Rendering preserves manual media, excludes published/stale/unreviewed drafts and prior image attempts, and allows urgent held drafts to receive graphics without removing their publication hold. Smart News alerts now require media or explicitly allowed Telegram text-only output. Added square and portrait PNG renderer tests.
- `npm run build:all`, backend tests, and `git diff --check` passed. Migration deployment, scheduler integration and browser checks were skipped.

## Community and research scheduler gates — 2026-12-17

- Telegram and Instagram Community Managers now require completed setup. Market workflows use cached shared evidence while scheduled collection remains centralized in SchedulerService; manual Research API collection is unchanged. Setup wizard language is restricted to Uzbek and English, and its channel scheduling description now matches current behavior.
- `npm run build:all`, backend tests (22 suites, 69 tests), and `git diff --check` passed. Live provider and browser checks were skipped.

## Active brand context for Atlas — 2026-12-17

- Atlas now loads the completed workspace's selected brand and adds the shared Brand Strategy to conversation context. Expanded the helper with brand DNA, professional operating guidance, Atlas director responsibilities, and explicit permission and execution boundaries. Agent runtime continues to share the same helper.
- `npm run build:all`, backend tests (22 suites, 69 tests), and `git diff --check` passed. Database, browser, and provider checks were skipped.

## Scheduled publishing and Smart News — 2026-12-17

- Added persistent publication-slot and owner-alert claims, setup publishing options, automatic publication with final backend scope/target/risk guards, and Telegram private-chat verification for optional owner alerts. Opportunity strategy can mark urgent items; urgent drafts are prioritized, held for owner review, surfaced in Inbox and optionally sent as a private Telegram alert. Research cycles now start bounded market workflows when new evidence arrives.
- `npm run build:all`, backend tests (22 suites, 69 tests), and `git diff --check` passed. Migration deployment, live Telegram checks, browser interaction and real-channel publication were skipped. Scheduler/provider deployment flags remain opt-in; no live publishing was enabled.

## Database-backed workspace setup — 2026-12-17

- Added `setupPublishTimes`, setup validation and transactional start APIs, provider/channel readiness checks, scheduled office jobs, and a five-step workspace setup wizard. The wizard appears at the workspace entry until setup completes. Brand Strategy now follows the immutable agent security prompt; workflow and automatic-job execution also require a started, unpaused workspace. Setup keeps `autoPublish` disabled.
- `npm run build:all`, `npm --prefix backend test -- --runInBand` (22 suites, 69 tests), and `git diff --check` passed. Migrations were not deployed; browser interaction and live provider checks were skipped.

## Workspace setup and scheduled research — 2026-12-17

- Added persisted setup and research scheduling fields, migration `20261217190000_smart_onboarding`, and default office pause. Office resume and automatic publishing now require completed setup. Scheduled research claims a shared interval window; scheduler, automatic research jobs, and market workflows use the guarded collection path, while manual collection remains unchanged. Added the standalone Universal Brand Strategy helper without wiring it into the runtime.
- `npm run build:all`, backend tests and `git diff --check` passed. Database migration deployment and browser checks were skipped.

## Lazy routes and error feedback — 2026-12-17

- Replaced feature page static imports with lazy route chunks, added page loading and render error fallbacks, improved HTTP error messages, and added shared inline error UI. `npm run build` passed; output contains per-page chunks and a 328.52 KB main JS asset. `du -ah dist/assets | sort -rh | head -20` inspected the largest assets. Browser navigation test skipped.

## Audience learning — 2026-12-17

- Added opt-in per-brand audience learning, local topic classification and hashed discussion signals from successfully answered public community questions. Added API and Audience Intelligence dashboard; direct messages are excluded, source text and identities are not copied, and Draft with Atlas is hidden for summarized automatic signals. `npm run build:all` passed and `audience-topic.spec.ts` passed (5 tests). A validated pre-migration database backup was created at `/tmp/ai-os-v2-backups/ai-os-v2-manual-2026-12-17T09-05-38-549Z-f6277b6b-6e91-44ad-a320-52260dc74c87.dump`. Migration deployment is blocked because the configured local PostgreSQL endpoint `127.0.0.1:32768` is unavailable; the service was left stopped to prevent crash-looping. The only listed local clusters (5432/5433) are stopped and are not assumed to be the V2 database.


## Virtual Office layout — 2026-12-17

- Rebuilt the SVG office with team workspace, CEO office, meeting and break rooms, dynamic agent desks, active monitor states and reduced-motion support. Reordered Agents page to show the office and meeting room before employee cards; moved Office Settings into a collapsed advanced section. `npm run build` passed. Browser visual verification skipped. No AI or external media services used.


## Real agent activity — 2026-12-17

- Added process-local in-flight model request counts, surfaced them in Office overview, and switched Atlas and Virtual Office to a shared visibility-aware 10-second refresh hook. Agent cards now map activity using backend IDs and display localized operation labels. Atlas composer supports Enter to submit and quick prompts include today and tomorrow tasks. `npm run build:all` passed. Restarted `ai-os-v2`; `/web-ready` confirmed schema `20261217160000_agent_model_selection`. `git diff --check` passed. Browser interaction was skipped. No database or provider changes.


## Settings and platform navigation — 2026-12-17

- Reduced Settings to five categories, moved Telegram and Instagram controls to platform tabs, and redirected legacy Settings links. Connection configuration now lives on each platform page; provider heading and Settings theme selector were removed. `npm run build` passed. Browser interaction and backend checks skipped for this frontend navigation change.


## Instagram Community Manager — 2026-12-17

- Added account-scoped public comment queue, AI classification, reply verification, CEO escalation, daily send cap and Settings controls. `npm run build:all`, five targeted Instagram service tests and 28 disposable PostgreSQL integration cases passed. Created and validated a fresh V2 backup, applied the migration, restarted V2 and confirmed readiness. Zernio `@tech_tunez` is connected, but no Brand Profile exists in V2, so automatic replies remain disabled. Live comment and browser tests skipped per owner request.

## Instagram Inbox — 2026-12-17

- Added read-only, configured-account Zernio inbox overview, post comments and DM conversation previews in Settings. Provider permission checks remain separate; no AI or reply calls were added. `npm run build:all` and two targeted account-scope tests passed. Restarted V2 and confirmed `/web-ready`; no migration was needed. Live Zernio and browser verification skipped.

## Telegram Bot Builder — 2026-12-17

- Added database-backed welcome text, nine editable menu actions, trends/resources text, private-chat keyboard replies and explicit Telegram command registration. Published-post links read confirmed publications only; suggestions and partnerships escalate to the CEO inbox. `npm run build:all` and 28 disposable PostgreSQL integration cases passed. Verified an existing backup archive, applied the Bot Builder migration, restarted V2 and confirmed `/web-ready` on the new schema. Live Telegram and browser interaction were skipped.

## Telegram autonomous community — 2026-12-17

- Added disabled-by-default Telegram polling, persistent message queue and Settings controls. In-scope text replies use Community Manager routing; uncertain sends and sensitive messages go to the CEO inbox. V1 and V2 use different bot tokens; V1 was untouched. `npm run build:all` and 28 disposable PostgreSQL integration cases passed. Verified an existing backup archive, applied the new migration, and confirmed V2 service readiness on the new schema. Live Telegram delivery and browser interaction were skipped.

## Integration configuration — 2026-12-17

- Added database-backed Telegram channel and Zernio Instagram account targets with environment fallback, provider verification, publication guards, and Settings controls. Existing V2 backup archive passed `pg_restore --list`. `npm run build:all` passed. Applied the pending CEO meetings and new integration-target migrations, restarted `ai-os-v2`, and confirmed `/web-ready` reports the new schema. Browser, live provider, and full regression checks skipped.

## Settings Center — 2026-12-17

- Added URL-selected Settings categories, live integration status, theme controls and database-backed publishing policy controls. Preserved the existing Automation page. `npm run build` passed; browser and backend regression checks skipped.

## Colorful sidebar icons — 2026-12-17

- Added per-section colors and hover/active styling to sidebar navigation icons. Frontend styling only; build and browser verification skipped as requested.

## Workspace navigation and theme — 2026-12-17

- Reorganized grouped navigation, added local sidebar search and platform SVG brand icons, updated dark/light tokens and sidebar styling, and kept Content Bank out of placeholder routing. Header longest-path matching was already present. `npm run build` passed; browser verification skipped.

## Meeting decisions to workflows — 2026-12-17

- Added endpoints that turn ended-meeting decisions into deduplicated, approval-gated workflow plans, plus a UI using Atlas workflow status and controls. `npm run build:all` passed. Restart exposed the unapplied MeetingSession migration through the release schema guard; `ai-os-v2.service` was stopped to prevent crash-looping. Migration deploy was not run because the earlier task explicitly deferred it.

## Persistent CEO Meeting Room — 2026-12-17

- Added MeetingSession Prisma model and pending SQL migration, meeting API/module/service backed by ModelRouter quota controls, and persistent frontend meeting history. `npm run build:all` passed; today's database dump lists successfully with `pg_restore --list`. Migration deployment was not run per instruction.

## CEO Meeting Room — 2026-12-17

- Added a frontend meeting flow that invites up to four active agents and gathers sequential discussion through the existing agent runtime API. Invited participants are displayed in the office meeting room. `npm run build` passed; browser verification skipped.

## Virtual Office — 2026-12-17

- Added the dynamic office map to AI Team using the existing 15-second office activity polling, preserving agent cards and controls. Renamed the sidebar entry and documented the feature. `npm run build` passed; browser verification skipped.

## Atlas Live Dashboard — 2026-12-17

- Added live office overview to Atlas with 15-second polling, agent and draft counts, provider and scheduler states, and error handling. Extended frontend office API types and documented the feature. `npm run build` passed; browser test skipped.

## Web status panel — 2026-12-17

- Settings now polls `/web-ready` every 10 seconds and displays live server status, uptime and schema detection. `npm run build` passed; broader tests skipped.

## Background service documentation — 2026-12-17

- Added `docs/features/background-service.md` with the V2 service location and management commands. Documentation-only change; checks skipped.

## V2 user service — 2026-12-17

- Installed and enabled `ai-os-v2.service` because `ai-os.service` belongs to the running V1 application. Stopped the old terminal V2 backend on port 3000. Verified the V2 service is active and `/web-ready` returns ready; V1 service remains active. Full regression checks skipped.

## Local owner access documentation — 2026-12-17

- Added `docs/features/local-owner-access.md` with configuration, related code, behavior, security boundaries and known limitations. Documentation-only change; checks skipped.

## Local web owner UI — 2026-12-17

- Removed frontend bearer-token session handling, made provider status load on entry, and removed the provider unlock form. Legacy desktop backup token calls now fail explicitly. `npm run build:all` passed; broader tests skipped.

## Local owner access — 2026-12-17

- Added an opt-in owner bypass for same-origin requests from the loopback web frontend and enabled `AIOS_LOCAL_OWNER` in the private backend environment. Source conditions checked; integration tests skipped because backend dependencies are unavailable in this workspace.

## Web scripts and backend logs — 2026-12-17

- Added root backend and combined build scripts, switched `start:web` to web environment variables, and enabled Nest startup logs. Checked package JSON and script values; build and test suites skipped for this small configuration change.

## Web HTTP readiness — 2026-12-17

- Renamed the backend HTTP helper to `web-http.ts` and changed its readiness endpoint to `/web-ready` with service, ready status, schema and process uptime. Targeted backend type check pending; full suite skipped.

## Web bootstrap environment fallback — 2026-12-17

- Backend bootstrap now prefers `AIOS_WEB_FRONTEND` and `AIOS_WEB_MIGRATIONS`, with the desktop environment variables as fallbacks. Targeted source check passed; full test suites skipped for this configuration-only change.

Last reviewed: 2026-12-16

## Phase 0–1 — Build and publication safety

- Backend build generates Prisma, and frontend and backend lint run read-only. The shared Nest bootstrap configures the production API and offline HTTP tests.
- Publication attempts now persist identity, policy and draft revisions, reservation and lease state, and audit events. The owner can stop new sends in Settings and Automation, then review in-flight and uncertain work in Atlas Inbox.
- Telegram supports owner-verified receipt recording. Zernio supports read-only reconciliation by provider post ID or stable attempt reference. Only confirmed failures can be explicitly retried.
- Frontend and clean backend build and lint passed. Prisma validation, all 25 existing unit tests and 15 offline HTTP scenarios passed. All 15 SQL migrations ran in an isolated PostgreSQL cluster. The socket-based Prisma integration run is pending on a host that permits Unix sockets.
- Run the full PostgreSQL gate before deployment. The next implementation work is the V1 read-only data mapping and import rehearsal. See the [Phase 0–1 result](audit/PHASE-0-1-RESULT.md) and [roadmap](audit/IMPLEMENTATION-ROADMAP.md).

## Frontend foundation snapshot — 2026-12-14

The following entries describe the earlier foundation snapshot.

## Implemented

### Frontend foundation
- Design tokens, dark/light themes and global styles.
- Persistent theme and sidebar preferences.
- Reusable Button, Card, Textarea and CommandComposer components.
- HashRouter desktop shell with a persistent, hideable unified sidebar.
- Central navigation configuration and keyboard-accessible navigation search.

### Atlas workspace
- Persistent, isolated local conversation drafts with legacy draft migration.
- Shared compact command composer and model preference selector.
- Quick actions append suggestions without replacing existing text.
- Optional `POST /atlas/plan` frontend integration, enabled by `VITE_ATLAS_API_URL`.
- Successful plans and errors are shown per conversation; proposed steps are explicitly not executed.

### Agent management surfaces
- Virtual Office catalog, search, department filtering and profile routes.
- Local Agent Builder and per-agent Prompt Studio with explicit save, model preference and bounded prompt history.
- Individual agent chat surfaces with isolated persistent drafts and chat-local model overrides.
- Agent chat sending remains disabled; no simulated assistant messages are shown.

### Audit cleanup
- Removed verified empty, unreferenced generic component and utility stubs.
- Removed unused Vite demo assets and replaced the Vite favicon with AI OS branding.
- Consolidated model preference values and labels into a shared type module.
- Moved the active documentation tree from `src/docs/` to the repository-level `docs/` location.

## Not implemented yet
- Atlas backend, authentication, authorization, tool execution and approval flow.
- Agent runtime, model/provider integrations, persistent server-side conversations and memory.
- Real execution verification, analytics and scheduled automation.
- Other planned product modules. Their placeholders and plans remain in the repository.

## Architecture decisions
- Atlas is the intended primary natural-language control surface; manual pages remain optional inspection and configuration surfaces.
- Frontend state is not an authorization boundary. Backend tools must validate identity, permissions, approvals and side effects.
- Local storage is for local UI preferences and drafts, not secure or shared business data.
- Planning responses must never be presented as completed execution.
- Application code now lives directly under `src/`; no storage keys, persistence versions, routes or feature behavior changed.

## Verification
- `npm run lint`: passed during the audit.
- `npm run build`: passed during the audit.
- Headless Chrome rendered Atlas with its unified sidebar, composer and model selector. Broader route/interaction checks are blocked by local debugging and subprocess socket restrictions.
- See [CODE_AUDIT.md](./CODE_AUDIT.md) for the detailed audit record and check results.

## Recommended next step
Implement and review the Atlas planning backend contract, including authentication, authorization, request validation and explicit no-side-effect guarantees, before connecting any task execution tools.

## Final foundation cleanup — 2026-12-14
- Flattened the nested source tree, preserving all 73 moved files byte-for-byte, including planned modules.
- Updated `src/main.tsx`, `src/App.tsx` and `src/index.css`; existing TypeScript/Vite configuration already resolves the conventional structure.
- Build and lint passed after the move. Production JS and CSS hashes match the preceding audit build.
- Reviewed routing: Atlas, navigation placeholders, Agent Builder, profiles and chat routes retain their definitions; runtime browser checks could not be completed.
- Git investigation: `.git` is an empty read-only tmpfs mount in this environment, and `git rev-parse` fails. No repository was initialized or overwritten.
- Headless Atlas page-load smoke check passed with an isolated profile. Full smoke automation was blocked by `EPERM` connecting to its debugging port and Chrome subprocess socket restrictions.

## Planner foundation
- Added task and status types plus runtime response validation for the read-only planner endpoint.
- Implemented weekly calendar selection in `Asia/Tashkent`, chronological task display and clear unavailable/loading/error states.
- Added the Planner route, excluding it from navigation-derived placeholder routes.
- Added an Atlas handoff that opens a fresh conversation with the selected date in its prompt.
- No persistent task store or fabricated task data was added. Backend access remains disabled unless the Atlas API URL is configured.
- Build and lint verification pending in this change.

## Task 01 — Runtime Foundation

- Agent Builder, Virtual Office, Agent Profile and Prompt Studio share PostgreSQL agent records. Agent Chat submits text tasks to the authenticated runtime. Legacy browser records have an explicit, retryable import with revision history.
- Model routing distinguishes subscription, verified free and ineligible funding. PostgreSQL stores hourly safety counts and cooldowns. Gemini uses the public API with operator-confirmed free eligibility, and Antigravity execution is disabled.
- Growth Lab reads authenticated, period-filtered publication and metric data. Experiments are shown as unavailable because there is no experiment store.
- The additive migration and offline tests run against isolated PostgreSQL. Apply the migration to the V2 application database before deploying the new build. Live provider eligibility and production-browser import remain deployment checks.
- Verification passed with 29 backend unit tests, 16 isolated PostgreSQL HTTP tests, all 16 SQL migrations, both builds and both lint checks. A headless browser smoke test exercised the UI against offline HTTP fixtures.

## Task 02 — Agent Intelligence Foundation

- The agent runtime assembles an immutable policy, editable prompt and role, owner task, scoped Brand DNA and memory, selected prior work, operating mode and authorized tools. Retrieved evidence stays in data messages under a configurable budget.
- Eight catalog agents have editable baseline role specifications and proposed prompt defaults. Existing prompt revisions and catalog identities are preserved. Prompt Studio can stage a proposal or rollback, compare it with the active prompt, and inspect a mocked context preview without calling a provider.
- Scoped memory supports owner-managed team, agent and brand knowledge, preferences, lessons and work references. Runtime outputs are never automatically written into factual memory.
- Agent runs persist validated structured results and bounded tool audit records. The only exposed model tool reads the current agent's metadata. Existing workflow consumers receive the text deliverable and drive their own deterministic artifact validation.
- Deployment requires the additive `20261216110000_agent_intelligence` migration after Task 01. Atlas Intelligence, live inference verification and provider expansion are outside this phase.
- Verification passed with 32 backend unit tests, 18 isolated PostgreSQL integration tests, all 17 SQL migrations, both builds and both lint checks. A headless browser smoke test with offline HTTP fixtures covered proposal staging, mocked context preview and memory creation/removal.

## Task 03 — Atlas Intelligence & Orchestration

- Atlas conversations now execute validated English and Uzbek owner commands, ask for missing details, and persist results alongside the conversation. The workspace shows workflow state, artifacts, approval decisions and scheduler context.
- The workflow planner selects from active, capability-described agents. PostgreSQL persists the plan, dependency graph, attempts and transitions. The local scheduler runs at most two independent tasks across workers. Agent results and handoffs are reused through scoped, bounded retrieved-data messages. Atlas reviews results and can request one revision. Quota deferrals and interrupted leases retain durable state.
- Atlas can schedule one-off or daily research, queue timed internal post preparation, and suppress automatic publication for the next owner-local day. The existing editorial and rendering paths remain available, and Atlas can invoke the existing renderer for a local draft.
- Prompt activation, rollback, mode changes and lifting an emergency stop use the existing Approval Engine. The owner must approve. Rollback creates a revision using the exact archived text. Publication guards and provider funding checks run in the backend.
- Verification passed with both builds, both lint checks, 38 backend unit tests and 21 isolated PostgreSQL integration tests. All 18 migrations applied to the disposable database. Inference and platform transport were mocked. No live publication, paid inference or deployment was performed.
- Deployment requires `20261216120000_atlas_orchestration`. See [backend migration instructions](../backend/README.md#task-03-migration-and-worker) and [Atlas command architecture](features/atlas-command-engine.md).
- Remaining scope includes unsupported Atlas integrations, schedule patterns beyond documented forms, graph nodes for existing rendering and publication pipelines, and owner retry for planning requests deferred before a workflow is created.

## Task 04 — Market Intelligence Engine

- The existing Research module now manages public RSS and Atom feeds, GitHub release feeds and exact public HTML or text pages. Source proposals are disabled until validated and explicitly enabled. The collector canonicalizes URLs, preserves provenance, clusters related items, and applies conditional caching, leases, host rate limits and failure cooldowns. Owner-entered events retain a separate local date and public evidence reference.
- The Research Agent has scoped tools for stored evidence search, comparison, approved-source retrieval and prior research. Structured factual claims in market workflows require actual evidence IDs. Broad search availability is reported explicitly. Collected text stays in untrusted context.
- Atlas can inspect and schedule sources, summarize competitor and audience evidence, and queue durable brand-bound workflows. Collection persists an evidence snapshot before inference. Research Agent, Trend Analyst and Content Strategist use that snapshot through the existing runtime and quota guardian. Atlas review gates durable internal opportunities and filters repeated recent publication topics.
- The Market Intelligence workspace displays ranked evidence, reviewed opportunities, Uzbekistan records, observed competitor and audience data, source state, scheduled collection and workflow blockers. Competitor social engagement, a curated holiday feed and broad web search remain unavailable. Audience comparisons depend on sufficient recorded measurements.
- Verification used mocked inference, sources and publication transport. Both builds, both lint checks, 46 backend unit tests, 23 isolated PostgreSQL integration tests and all 19 migrations passed. A headless browser smoke test covered authenticated market views, source validation and enablement, and the Atlas workflow handoff with mocked HTTP responses. No live collection, inference, publication or deployment was performed.
- Deployment requires `20261216130000_market_intelligence`. See [backend deployment](../backend/README.md#task-04-migration-and-sources), [market architecture](features/market-intelligence.md) and [source adapter instructions](features/market-source-adapters.md).

## Task 05.1 — Content Production Workflow

- Atlas now queues Uzbek or English Telegram and Instagram copy from reviewed opportunities. Content Strategist and Copywriter use the original evidence snapshot, the current Brand DNA revision, scoped preferences and active agent prompts. Atlas reviews both structured artifacts with a single revision shared across the workflow.
- The scheduler commits accepted copy and task completion together. The existing draft model stores original attribution and a unique production task reference. Atlas shows task state, blockers and the saved draft link. Content Studio edits the text using its existing revision check. The publishing path requires media.
- Changed the Atlas intent and market action, workflow runner and editorial validation, runtime context check, draft schema and API, publication guard, Atlas and Market Intelligence cards, and Studio draft editor. Deployment requires `20261216140000_content_production`.
- See [editorial workflow](features/editorial-intelligence.md), [Atlas commands](features/atlas-command-engine.md) and [remaining work](ROADMAP.md).
- Both builds and lint checks passed, along with 49 backend unit tests, 23 isolated PostgreSQL HTTP tests and all 20 migrations. Regression coverage exercises both channels, original citation retention after a research edit, Brand DNA and prompt revisions, one Atlas revision, lease recovery and request replay, editing, and rejection at the publication boundary. Inference and publication transport were mocked. Live language quality and browser interaction were outside this verification.

## Task 05.2 — Creative Designer Intelligence

- Atlas and Content Studio queue Designer on a saved draft using Brand DNA, the active Designer prompt, original cited context and platform-specific visual requirements. Atlas reviews the structured brief. Source-media selections are stored as references, with usage rights left for owner review.
- Visual brief and image prompt revisions preserve the generating run and system prompt revision. Owner edits are revision-checked, and accepted workflow writes are atomic with task completion. Draft and brand revision checks block stale saves. The existing local renderer remains available separately.
- Changed the creative schema, workflow and Atlas routing, visual revision persistence and API, Studio editor, Atlas status card, and targeted test fixtures. Deployment requires `20261216150000_visual_briefs`. See [Creative Engine](features/creative-engine.md) and [Atlas commands](features/atlas-command-engine.md).
- Saved fast-development rules in the root [AGENTS.md](../AGENTS.md). Actual image generation, source-media retrieval and rights verification remain future work.
- Both builds and lint checks passed. Nine targeted unit tests and two disposable PostgreSQL integration tests passed with mocked inference. Integration covered the local renderer, opportunity-to-brief execution, Brand DNA and Designer prompt provenance, media references, lease recovery and request replay, owner edits, prompt-only regeneration and stale status. The full regression suite and browser checks were skipped in fast-development mode.

## Task 05.3 — Image Generation & Asset Management

- Atlas and Content Studio share draft image preparation. Owners can edit visual brief prompts, request generation or regeneration through an eligible adapter, upload replacements, import cited source images with rights confirmation, and render local graphics as a distinct asset type.
- V2 PostgreSQL stores PNG bytes, provenance, generation prompts, visual and draft revisions and attempt status. Activation and the publication revision update commit together. Copy and media revisions are independent, and failures preserve the current image. Platform sizing and optional corner watermarks are applied locally.
- Added the adapter registry, authenticated asset endpoints, raster normalization and safe source import. Updated draft and publication media reads, Atlas commands and the Studio asset panel. Deployment requires `20261216160000_draft_image_assets`. Production generation remains disabled until a supported adapter can verify entitlement, quota and zero paid overage.
- Passed 9 targeted unit tests, 3 targeted PostgreSQL integration cases, backend compilation, frontend type checking and lint on changed code. Integration covered mocked generation, upload, source selection, persistence, idempotency, fallback to the current image after failure and stale publication-revision rejection. Full regression, frontend bundling, browser checks and live provider/source-media calls were skipped. No paid inference or publication was performed.

## Task 05 — Content & Creative Studio milestone

- Preserved Tasks 05.1–05.3 and added owner-idea and saved-draft adaptation entry points to the existing editorial workflow. The repository already had a carousel parser and renderer, a basic FFmpeg clip endpoint, highlight and finishing helpers, and a Video Studio placeholder. The new Studio uses the existing renderer, draft assets, Brand DNA, agent runtime and Atlas scheduler.
- Added editable carousel and video projects with immutable specifications, revision restoration, Atlas editorial plans, targeted slide regeneration, PNG/TAR and MP4 export, authorized disk-streamed video imports, source replacement, SRT/WebVTT, bounded long-transcript scanning, clip candidates, translation and original-short storyboards. Local exports support fixed filters for framing, ordered cuts, text, captions, audio and thumbnails.
- Content Bank reads authenticated drafts and reviewed opportunities and includes searchable creative projects with archive and owner-authorized deletion. Atlas exposes English and Uzbek project commands. Prompt Studio offers revision 2 proposals for the four creative roles while preserving active prompts.
- Main changes are in `backend/src/studio`, the creative renderer, orchestration and Atlas command services, Studio/Content Bank/Atlas frontend and the disposable PostgreSQL fixtures. Deploy `20261216170000_creative_studio` with the [backend deployment steps](../backend/README.md#task-05-creative-studio-migration-and-worker). Runtime dependencies are FFmpeg, FFprobe and DejaVu Sans. Local Whisper is optional and uses `STUDIO_WHISPER_MODEL`.
- Both builds and lint checks passed. 57 unit tests passed. The consolidated database suite applied all 23 migrations and passed all 25 integration cases. The Creative Studio case rendered real multi-slide PNGs, a captioned vertical clip and an original still-based short with FFmpeg. It checked revision conflicts, original cue preservation, mocked Atlas review and translation, owner-idea and draft-adaptation workflows, archive/delete, cancellation before execution and scoped range authentication. The headless browser smoke test used mocked HTTP fixtures.
- Live provider calls, live publication and deployment were skipped. Actual Whisper inference could not run because `whisper-cli` and a local model were unavailable. Live GPT Image, AI video, cloud transcription and ElevenLabs remain disabled. Studio media publication transport, exhaustive editorial ranking of long transcripts, comprehensive brand-asset reuse and automated cache retention remain open. See [Roadmap](ROADMAP.md).

## Task 05.8 — Real system integration and stabilization

- Verified the actual V2 target at `127.0.0.1:32768/ai_os_v2`. Created and validated private backups in `backend/storage/backups/` before applying ten pending migrations and the new `20261216180000_publication_media` migration. Prisma now reports 24 applied migrations and an up-to-date schema. V1 was untouched.
- Corrected the catalog initializer’s hard-coded port. Initialization added Atlas and eight built-ins, preserving the three existing custom agent records, their active prompt revisions, all five archived prompt revisions and existing policy and quota records. The actual database had zero agent memory records and zero Brand DNA profiles. Market Intelligence now exposes the existing Brand DNA creation endpoint.
- Verified backend startup on loopback, frontend startup on port 5178 because 5173 was occupied, and authenticated browser navigation. Atlas resolved the representative Uzbek reads and clarification commands and persisted a real Research Agent assignment. The scheduler was disabled, so the assignment remains queued. Planner now shows scheduled jobs and Atlas workflow tasks from the database. Automation and platform pages display actual application flags and integration status.
- ChatGPT was connected with sharing enabled and returned nine models. Usage confirmation was still false. Gemini had no configured key. Antigravity 1.5.30 returned connected status, models and an observable weekly balance of about 99.4% during verification, with execution disabled. GPT’s provider-side quota reserve remains unobservable. No live inference was attempted. See [owner settings](features/provider-management.md#task-058-operational-status).
- Connected immutable Studio exports and explicit Telegram text mode to publication draft revisions and the existing policy gates. Telegram supports text, photos, albums and H.264 MP4. Instagram through Zernio supports images, carousels and vertical MP4. Preflight performs local validation without a platform call. Neither transport was configured or enabled on the actual installation.
- Both builds and lint checks passed, with 57 unit tests, a consolidated 26-case PostgreSQL integration run, and three targeted database cases after the final editorial and Planner changes. The TechTunez fixture covered collected evidence through reviewed copy, visual preparation, local graphics and valid media. Platform writes and editorial inference were mocked. Chrome verified real UI commands, Planner, Automation, Studio, agent routes and nine prompt previews. Publication, live provider execution and optional Whisper were excluded.
- Version 3 of the professional prompt proposals is available through Prompt Studio. Active prompts were preserved. Main changes are in publishing, Studio media handling, Atlas and Planner, provider routing, and the frontend settings and preparation controls. See [publishing integration](features/publishing-integration.md) and [startup instructions](../backend/README.md#task-058-operational-startup).

## Task 06 — Autonomous Office

- Completed the persisted office paths across the scheduler, Atlas, Virtual Office, Planner and Inbox. Brand settings control mode, pause, reserve, platform, freshness, format and topic preferences, and activity limits. Atlas schedules internal responsibilities and reuses the existing evidence, content and creative workflows. Planner can cancel eligible jobs. The worker recovers bounded internal attempts and preserves uncertainty for external publication recovery.
- Added persistent Inbox transitions, deduplicated risk signals, deterministic daily and weekly reports, measured agent activity and reviewed brand onboarding. Office publication validates brand mode, hold, reviewed copy, freshness and limits within the existing policy path. The migration is `20261216190000_autonomous_office`. See [deployment](../backend/README.md#task-06-autonomous-office) and [operating guide](features/operations-engine.md#autonomous-office).
- Main changes are in `backend/src/operations`, Atlas owner actions, publication authorization, Prisma schema and migration, and the Virtual Office, Planner and Inbox frontend. The milestone verification uses disposable PostgreSQL, mocked inference and mocked transport. Production migration, a desktop browser session, live integrations and paid inference were skipped. V1 was untouched. Remaining schedule, onboarding, crisis coverage and KPI limitations are in the [Roadmap](ROADMAP.md#autonomous-office-follow-ups).
- Verification passed with 59 unit tests, 27 consolidated disposable PostgreSQL integration tests and all 25 migrations. After tightening the publication guard, a targeted rerun passed the scheduled-publication and Office integration cases, including a brand in Copilot under a globally Autonomous policy and an unreviewed draft in Autonomous. Both builds, frontend lint, targeted backend lint and the final backend type check passed. Full backend lint was skipped. No real publication or paid calls were made.

## Task 07 — Growth & Community Intelligence

- Growth Lab reads confirmed publications and nullable measurement snapshots. Manual imports preserve source and observation time. Optional Telegram member counts and on-demand Zernio Instagram post analytics are scoped to an explicitly configured brand/account. Zernio snapshots include available views, reach, likes, comments, shares and saves. Cohort comparisons use platform, source and observation day with a three-post minimum.
- Persisted observational experiments, approved strategy history, scoped strategy memory and redacted community signals. Atlas can propose hook experiments, produce deterministic growth reports and strategy proposals, and prepare Community Manager drafts. Owner-approved audience topics enter Content Bank with evidence IDs and feed the existing production workflow. Owner-approved reply drafts remain local. Growth review, Telegram count collection and experiment evaluation reuse Office scheduling. The two growth/community roles have version 4 Prompt Studio proposals.
- Changes span the Intelligence module, Telegram/Zernio adapters, Atlas owner actions, Office worker and reports, market audience reports, content preparation, Prompt Studio, and Growth Lab. Deployment requires `20261216200000_growth_community_intelligence` after Task 06. See [deployment](../backend/README.md#task-07-growth-and-community-intelligence) and the [remaining work](ROADMAP.md#growth-and-community-follow-ups).
- Passed 59 backend unit tests, 28 disposable PostgreSQL integration cases with 26 migrations, both builds, frontend lint and targeted backend lint. Verification covered nullable versus observed-zero metrics, snapshot and signal deduplication, brand isolation, experiment results, reply authorization, untrusted feedback context, strategy approval and the scheduled Atlas report. Platform analytics and inference were mocked. Full backend lint, browser testing, live platform checks and production migration were skipped. No real content or replies were sent and no paid inference was used. V1 was untouched.

## Task 08 — Linux desktop release candidate

- Added Electron production startup, same-origin loopback UI/API, schema and catalog prechecks, single-instance and backend lifecycle controls, scheduler pause/resume, tray and optional XDG login launch. Added local backup history, retention, encrypted export, guarded database restore and bounded disk usage measurement. Manual offline file-media backup is documented.
- Confirmed the actual V2 target, restored a private backup into a matching disposable PostgreSQL container, and applied `20261216190000_autonomous_office` and `20261216200000_growth_community_intelligence`. All 26 checksums match. The actual installation retains 12 agents and five archived prompt revisions. No Task 08 schema change or V1 modification.
- Atlas resolves an unambiguous draft reference for local image preparation. Settings now inspects Gemini and Antigravity status. Telegram checks the existing bot posting permission and linked discussion association. The nine-agent [prompt audit](audit/task-08-agent-prompts.md) records effective configuration and proposed changes. Active prompts were preserved.
- Both builds, both lint checks, 59 unit tests and 28 disposable PostgreSQL cases passed. The expanded targeted TechTunez case used persisted PostgreSQL artifacts and real local rendering, with mocked inference and platform transport, then carried an observed metric into approved strategy memory. Final extracted-package backend checks and encrypted restore passed. Host sandbox restrictions blocked the packaged GUI session. Live providers, real publication and replies, Whisper and desktop UI smoke tests were skipped.
- [Release readiness](RELEASE.md) records the x86-64 Debian artifact, measured backend startup, open P0 and rollout requirements. [Desktop operations](features/desktop.md) covers installation, upgrades, recovery and local storage.

### 0.8.1 — Debian launcher correction

- Fixed the installed launcher’s runtime root when Electron reports development mode for the unpacked Debian layout. Rebuilt the Debian installer and verified that the extracted package and source launcher both resolve the production frontend and backend. Installed launch remains pending interactive sudo. Frontend and backend regression suites were skipped for this launcher-only correction.

### 0.8.2 — Linux display compatibility

- The Debian launcher defaults to X11 when an X display is available. It retains Electron auto-selection for Wayland-only sessions and offers explicit X11, Wayland and GPU-disabled modes via the application menu and terminal. Existing `--ozone-platform` overrides remain supported.
- Rebuilt the Debian package with the existing production frontend and backend. Nine extracted-launcher checks, desktop entry validation, shell and packaging syntax checks, and inspection of the sandbox helper ownership and mode passed. Installed GUI launch remains pending interactive installation. Frontend, backend and database suites were skipped for this launcher-only change.

### 0.8.3 — Installed runtime and menu startup

- Confirmed the live 0.8.0 binary reported development mode despite both production builds being installed. Added a Debian layout marker and resolved runtime paths relative to the packaged entry point. The XWayland launcher and Chromium sandbox settings carried forward.
- Linked this workstation’s default desktop profile to the existing private V2 configuration and storage so menu launches use the same installation as terminal launches. The staged 0.8.3 GUI and production API were verified with the installed sandbox helper. This focused check did not run frontend, backend, or database regression suites.

- Installed 0.8.3 was confirmed on the workstation. The desktop rendered Atlas, the local health endpoint returned healthy, and startup verified the configured owner token in 1,384 ms. The Atlas renderer still requires the owner to unlock the session in Settings after launch.

### Configuration audit

- Added the complete [V2 configuration inventory](CONFIGURATION.md) and aligned the backend example with reachable configuration. Preserved both private environment files. The audit records Settings gaps, dormant and obsolete variables, deployment and credential-storage boundaries, and safe V1 reuse.
- Read-only checks confirmed Telegram bot posting permissions and a linked discussion group, one active Zernio Instagram account, and Gemini text model discovery. Telegram still requires a numeric V2 target and Zernio needs an explicit account ID. Gemini inference eligibility remains unverified. The running desktop health endpoint responded, but the current file’s bearer returned 401, limiting authenticated provider diagnostics. No inference, publishing, credential changes, or regression suite was run.

- With owner authorization, organized the private V2 environment using the supported configuration groups. Saved the numeric Telegram channel after verifying the bot’s posting permission and selected the only active Zernio Instagram account. Existing credentials and the V2 database connection were preserved. Scheduler, publication and Gemini inference remain off. No live publication or inference was performed.

### Local browser startup

- Added `npm run start:web` to serve the compiled UI and authenticated API on loopback from the existing V2 configuration. Chrome verified frontend and health responses, anonymous authentication rejection, successful owner unlock, and an editable Atlas composer. No Atlas message was submitted. Desktop authentication changes, packaging, and full regression tests were skipped.

## AI OS Consolidation — 2026-12-17

- Added persisted per-agent model selection with provider eligibility checks, shared runtime/Atlas routing, provider model selection UI, consolidated sidebar and Analytics tabs, brand glyphs, and an advanced Prompt Studio disclosure. Telegram community polling now uses long polling with update offset acknowledgement. Added signed loopback Zernio webhook receiver and webhook-only comment ingestion with local queue recovery; external HTTPS tunneling is not configured. `npm run build:all` and backend tests (21 suites, 64 tests) passed. Migration deployment and service restart were not run: no application backup archive was found, and a direct `pg_dump` attempt failed with no diagnostic output. The user-scope service bus was inaccessible in the sandbox. Browser and live provider/webhook checks skipped.

## Release audit — 2026-12-17

- Created a release checklist that marks only verified items. `npm run build:all` passed and backend tests passed (22 suites, 69 tests). The pre-migration backup is present and valid. `npx prisma migrate status` and deploy could not connect to configured PostgreSQL at `127.0.0.1:32768`; no alternate cluster was assumed. The V2 service remains stopped because its database is unavailable. Live provider, browser and publication checks were not run. See `docs/RELEASE-CHECKLIST.md`.

## Audience, publishing and model routing completion — 2026-12-17

- Connected the Audience Learning toggle and successful Telegram/Instagram community replies to the opt-in, redacted topic collector; aggregated signals are rejected as direct reply requests. Added publication history, preflight preview, explicit manual publish/retry UI and automatic hold control using the existing guarded publishing APIs. Added persisted primary/fallback model routing for AUTO requests, validated provider models, exposed routing settings, and directed Atlas to its configured model.
- `npm run build:all` passed. Backend suite passed (22 suites, 69 tests). Created and fully validated a fresh V2 database archive before deploying `20261217170000_audience_learning` and `20261217180000_model_routing_policy`. Started `ai-os-v2`; systemd reports active and `/web-ready` reports `20261217180000_model_routing_policy`. Prisma reports the database up to date. Provider, webhook, browser and live publishing tests were not run. Updated [Audience Intelligence](features/audience-intelligence.md), [Publishing Integration](features/publishing-integration.md), [Model Router](features/model-router.md) and the [release checklist](RELEASE-CHECKLIST.md).

## Channels navigation — 2026-12-17

- Replaced the sidebar navigation with Atlas, Channels, Content, Calendar, Inbox, Analytics, AI Team and Settings. Added a lazy-loaded Channels page showing configured targets, API credential presence and automatic publishing policy; added route-aware sidebar selection, platform page back-links, localized tab names and setup guidance for missing Telegram/Zernio credentials. Configuration reads are on demand and do not call an AI provider.
- `npm run build` and `git diff --check` passed. Browser interaction and live provider status checks were skipped. Updated [Platform Management](features/platform-management.md).

## Atlas onboarding and workspace navigation — 2026-12-17

- Added a locally hideable Getting Started guide with setup links and a first-content action that only prefills an editable prompt. Atlas now shows its Live Dashboard and Prompt Studio only when opened; hiding the dashboard stops its polling component. Removed duplicate Connections from Settings by redirecting the legacy section to Channels. Platform management actions now link to Automation settings or the existing Brands page instead of creating Atlas conversations.
- `npm run build` and `git diff --check` passed. Browser interaction and API polling observation were skipped. Updated [Workspace UI](features/workspace-ui.md) and [Atlas Conversation Engine](features/atlas-conversation-engine.md).

## Studio, Planner and AI Team views — 2026-12-17

- Split Content into route/query-aware Posts, Publication History, Carousel, Video and Ideas views so inactive workspaces do not mount or fetch. Added on-demand expandable draft editors that preserve unsaved editor state while collapsed, a compact create-post disclosure, localized editor labels, and history from the existing publication API. Planner now shows selected-day task totals, a scheduler warning link and an Atlas planning action. AI Team is organized into Office, Employees, Meetings and Settings tabs; Virtual Office and Meeting Room remain mounted during tab switches, Atlas is included in the roster, and its meeting button switches tabs.
- `npm run build` and `git diff --check` passed. Browser interaction and live API checks were skipped. Updated [Creative Studio](features/creative-studio.md), [Planner](features/planner.md) and [Virtual Office](features/virtual-office.md).

## AI provider settings — 2026-12-17

- Reorganized AI configuration into account, model selection, and agent model tabs without changing routing or agent model behavior. Reworked provider cards with localized connection readiness, compact ChatGPT profiles and usage safeguards; Gemini is separate and Antigravity inspection is collapsed by default.
- `npm run build` and `git diff --check` passed. Browser interaction and provider API checks were skipped. Updated [Provider Account Management](features/provider-management.md).

## Dynamic channel setup — 2026-12-17

- Replaced the static destination form with Telegram and Instagram connection cards. Instagram accounts and saved Telegram targets are checked on page entry; Setup tracks each selected channel and blocks progress until its backend status confirms publishing readiness.
- `npm run build` passed. Browser and live channel checks were skipped. Updated [Integration Settings](features/integration-settings.md).

## Per-task model controls — 2026-12-17

- Added persistent Gemini/GPT task model overrides, validated task-routing API and per-task provider selectors. Added lazy AI Control Center tabs for local quota reservations and read-only specialized engine configuration. Setup's Gemini check now requires eligible chat and writing models. Migration `20261217250000_task_model_override` follows existing migrations because the requested `20261217223000` would sort before already applied quota/cache migrations.
- `npm run build:all`, backend tests (26 suites, 82 tests), and `git diff --check` passed. Created and validated a fresh database backup before deploying `20261217250000_task_model_override`; Prisma reports all migrations applied. Browser/provider live checks and service restart were not run.


## GPT model discovery and readiness labels — 2026-12-17

- Confirmed `GPT_ALLOWED_MODELS` is unset (equivalent to an empty allowlist), so the connected GPT adapter returns zero permitted models. Temporarily logged the account catalog, excluding Astra, captured the available IDs, then removed the diagnostic logging. Provider UI now distinguishes account connection from inference/model readiness. Rebuilt and restarted the V2 service; `/web-ready` reports the current schema as ready.
- The allowlist itself remains unset pending owner selection of which account models to permit. The Atlas error screen was not reproduced in a fresh browser profile, which opens Setup Wizard; the existing conversation/browser state was unavailable for inspection.


## Local Setup draft and AI tab persistence — 2026-12-17

- Setup now restores and autosaves an in-progress local draft, including automatic media selection; successful Start clears the draft. AI Configuration restores its last selected tab.
- `npm run build` and `git diff --check` passed. Browser reload behavior was not manually exercised. Updated [Brand DNA](features/brand-dna.md).

## Provider model catalog review — 2026-12-17

- Read the connected ChatGPT model catalog and local Gemini `/models` catalog without sending generation requests. Astra variants remain excluded from the proposed GPT allowlist. Calculated and stored `GEMINI_FREE_KEY_SHA256` locally without displaying it. Gemini inference and free-tier confirmation remain `false`; GPT/Gemini model allowlists remain unset pending explicit model/free-tier selection.
- Build and tests were not run; no application code changed. The Gemini catalog lists models, but does not establish free-tier eligibility.


## Gemini local quota budget — 2026-12-17

- Changed Gemini per-model RPM/TPM/RPD reservations to use the configured limits at 100%; the ChatGPT 50% reserve remains unchanged. Updated Usage & Quotas labels to distinguish both policies.
- `npm run build:all` and `git diff --check` passed. Stopped the existing systemd backend, started the rebuilt app with `npm run start:web`, and verified `/web-ready` is ready. Backend tests were not run. Updated [Model Router](features/model-router.md).


## GPT non-Astra model allowlist — 2026-12-17

- Added the six catalogued non-Astra GPT IDs to the local `GPT_ALLOWED_MODELS` setting. Verified the account reports connected, sharing enabled, and six allowed models; no Astra ID is included. Restarted `npm run start:web` and confirmed `/web-ready`. Runtime usage confirmation resets on backend restart and must be re-confirmed in the UI.
- Build was not rerun because this change only updates local environment configuration; provider inference was not tested.

## Gemini free tier activation

- Enabled Gemini after owner confirmation of the project tier. Configured Gemini 3.1 Flash Lite as the default and allowed Gemini 3.5 Flash Lite alongside it. Restarted the local web process and verified readiness, inference status, and both eligible model entries. Build, automated tests, and live generation were skipped.

## Smart Schedule setup step

- Added the schedule editor, presets, timeline, and plan preview. Kept existing validation and draft persistence, including automatic graphics.
- Frontend build passed. Browser and backend tests were skipped.

## Setup Launch Center — 2026-12-17

- Added the final Setup summary, readiness display, check details, and repair navigation. Existing backend check/start and local draft persistence remain in use.
- Set local `ENABLE_LOCAL_SCHEDULER=true`; autonomous publishing settings were not changed. Restarted the web process and confirmed `/web-ready`.
- `npm run build` passed. Browser and backend tests were skipped.

## Telegram owner setup test — 2026-12-17

- Added a fixed `/start` and `/menu` reply for the verified owner before Setup completes, gated by Emergency Stop and `ENABLE_TELEGRAM_SETUP_TEST`. Community replies and publishing remain behind their existing gates.
- Enabled the local setup test flag and restarted the web process. `npm run build:backend`, `/web-ready`, and `git diff --check` passed. Live bot delivery and integration tests were skipped because `TELEGRAM_OWNER_CHAT_ID` is unset.

## Telegram owner chat connection — 2026-12-17

- Confirmed the V2 bot token receives private `/start` updates through Telegram API. Configured the matching private chat as the local setup owner, restarted the web process, and confirmed `/web-ready` is ready. No AI generation or publishing was invoked. Live reply delivery was not independently verified.

## Telegram Setup keyboard — 2026-12-17

- Added two owner-only Setup buttons to the fixed bot response; button taps are handled without AI calls. Full community menu gates remain unchanged.
- `npm run build:backend` and `/web-ready` passed after restart. Live Telegram button interaction and backend tests were skipped.

## Automatic Launch Center checks

- Run readiness checks on entry and when pending task consent changes. Show disabled publishing permissions explicitly.
- Full build passed. Browser and backend test suites were skipped.

## Local publishing permissions

- Enabled Telegram, Zernio and Autonomous publishing with owner approval. Restarted the backend and verified that Telegram and Instagram report connected with publishing enabled. Telegram also confirmed posting permission.
- Configuration only. Build, tests and live publication were skipped.

## Launch Start validation feedback

- Show the exact failed checks when the final Start validation blocks activation. A live readiness check with automatic graphics enabled passed all 12 checks.
- Full build passed. Restarted the local backend. Browser and regression suites were skipped.

## Atlas chat publication guidance

- Route short publication confirmations to the saved draft publication flow instead of model chat. Telegram live status confirmed channel connection and posting permission after retry.
- Backend build passed and service restarted. Browser and live publication were skipped.

## Atlas publication requests in Uzbek

- Recognize common Telegram publishing requests and direct the owner to the saved draft confirmation. Clarified the system prompt so chat does not infer missing integrations from missing context.
- Backend build and intent checks run. Browser and live publication skipped.

## Atlas Telegram draft publishing — 2026-12-18

- Atlas now recognizes explicit Telegram draft preparation and publishing commands. It resolves a completed draft from the preceding turn and uses the existing guarded PublishingService for owner requested delivery.
- `npm run build:all` passed. Backend tests passed with 26 suites and 82 tests. Restarted the local web process and confirmed readiness. No live post was sent.

## Research model fallback — 2026-12-18

- Added approved Gemini 3.5 Flash Lite as the final analysis route. Live routing now returns it for analysis. Strategy still has no approved Gemini model. GPT is connected and sharing, but usage confirmation is false.
- Backend build passed and local service restarted. Research task retry, live inference, and full tests were skipped pending provider confirmation.

## Workflow, routing and Content Workspace stabilization — 2026-12-18

- Workflow criteria now accept 3,000 characters, with field-specific plan errors and regression tests for the long Market criteria, dependency validation and Gemini model cooldowns. Agent requests use a structured Gemini response schema and one bounded correction. Workflow views show persisted blockers and suggested actions. Virtual Office considers current inference for desk activity instead of stale run records.
- Model routing prioritizes the requested task families and uses the approved 3.5 Flash Lite fallback for analysis and strategy. Gemini 429s are scoped to the rate-limited model. Setup checks chat, writing, analysis and strategy. Usage shows approved text models and daily local reservations, with GPT reserve policy distinguished from visible quota. Astra and automatic paid routes remain excluded. The V2 project's verified allowlist contains Gemini 3.1 and 3.5 Flash Lite. Stronger routes and Gemma require project-specific free eligibility. GPT runtime usage consent was false. Antigravity is connected for inspection with execution disabled.
- Content Workspace now queues persistent editorial production from Brand DNA, platform, language, topic and media, polls workflow status and restores the form and workflow after reload. Atlas draft commands and scheduled opportunity production share the same strategy/copy workflow. Image failure leaves saved copy intact. Telegram text delivery remains available with explicit owner confirmation. Instagram retains media preflight. Carousel and video continue through their existing Studio editors. Setup-based daily budget includes post slots and research cycles.
- Real Research Agent run in workflow `1c9a970f-06e3-4a16-a35f-c264e292b4a4` analyzed supplied Node.js source evidence through free Gemini 3.5 Flash Lite and passed Atlas review. The older generic research assignment remains blocked because its requested AI news was absent from stored evidence. Trend Analyst saved its text, but Atlas review initially returned an unverifiable result. Atlas review now requests a bounded decision schema and reports invalid review output with a safe retry action. The live retry deferred at the provider gate and remains queued for later review. The follow-on test strategy was cancelled before generating editorial opportunities.
- Live Content Workspace draft `f7a74862-1a48-4a95-b204-c3eabb0bb11a` and Atlas draft `cd750454-3368-46a3-8ab6-10866d00e96f` completed with Gemini 3.5 Flash Lite. Chromium verified form and workflow recovery and matched the saved text after reload. Both drafts are on automatic publication hold. Their publication record count is zero.
- `npm run build:all`, 90 unit/regression tests and 29 isolated PostgreSQL integration tests passed. The integration suite applied 41 migrations to a disposable PostgreSQL instance and covered image failure with saved copy, workflow dependencies, retries, publication and emergency-stop gates. The live database schema, provider credentials and saved configuration required no migration or update. Test requests ran with publication disabled at process level. V2 was restarted on port 32108 with its saved settings and `/web-ready` returned ready. V1 was untouched.
- Telegram readiness confirmed the channel, bot posting permission and linked discussion group. `/start` and `/menu` passed offline handler tests. Community processing is disabled in the saved configuration. Direct command and discussion membership probes did not return usable Telegram responses. Live command delivery and discussion replies were not verified. No live publication was attempted for the test drafts. Live Instagram media production, carousel/video export and targeted real tests of the stronger Gemini models, GPT and Antigravity were skipped.

## Editorial Office and research-to-draft verification — 2026-12-18

- Reviewed Core Recovery and addressed evidence handoff and Atlas review failures. Market strategy now receives an explicit local date window, can abstain with an empty opportunity list, and rejects duplicate evidence IDs. Research findings and limitations follow the accepted run to downstream agents and Atlas. Deterministic collection can run when inference capacity is full. Atlas evaluates claims against dated source evidence and exposes provider-stage status codes for transient failures.
- Content Bank shows reviewed ideas and persisted drafts, with channel-specific Atlas actions. Owner-requested opportunity drafts start on automatic hold. Calendar shows real publication slots, separates content workflow platforms and offers a Telegram/Instagram/internal filter. The current Setup still supports one primary channel for recurring automatic publication, while Telegram and Instagram draft preparation are separate.
- Active Setup offices receive deterministic daily briefings at 18:00 and Monday reviews at 09:00 owner-local time. Existing recurring reports are respected. The real scheduler created both recurring jobs and delivered two one-time verification reports to Atlas Inbox. The reports contained four completed activities and zero measured outcomes. Telegram and Instagram Growth endpoints returned zero measured posts. No metric values were invented.
- Verified live Market workflow `d6e986eb-2536-483a-80fd-024aba6279ca` on an isolated verification brand with no automatic office. Collection persisted three evidence records. Research, Trend Analysis and Strategy passed Atlas review through confirmed free Gemini 3.5 Flash Lite and one Telegram opportunity retained two Node.js source references. Official release metadata was checked against the cited source. The local source registry has three enabled industry feeds and no separately configured competitor or local news feed.
- End-to-end live production workflow `e583e49e-62bb-4904-8448-2aa89c44e541` completed Atlas-reviewed editorial planning and copywriting. Initial Atlas review hit Gemini HTTP 503 and initially disputed a verifiable release based on older model knowledge. Review now prioritizes supplied dated evidence and routes editorial review through approved writing models. One copy attempt used prose where JSON was required, so editorial stages now request separate structured schemas and each has a bounded revision. Final Copywriter output came from free Gemini 3.1 Flash Lite. Draft `58432248-9037-47aa-b7ee-21134558c3c6` contains 763 characters, two citations, Telegram text-only delivery and an automatic hold. Chromium opened it in Content Bank, confirmed copy persistence after reload and exercised both Calendar platform filters. PostgreSQL showed zero publications for the verification brand.
- Frontend and backend builds, 94 unit/regression tests, 29 isolated PostgreSQL integration tests and `git diff --check` passed. Verified readiness on port 32108 after restarting with the saved configuration. No migration or V1 changes. The test used only the approved free Gemini models. Live video/image generation, Community Manager delivery, Instagram analytics collection and live posting were skipped. Existing publication and approval gates were kept in place.

## Content Studio visual polish — 2026-12-18

- Added compact media mode, asset, visual brief, watermark, upload and publication control styling. Reworked image assets and visual brief panels into localized cards and added a responsive publication control grid in Content Workspace. V1 was untouched.
- `npm run build` and `git diff --check` passed. Automated tests and browser checks were skipped for this scoped frontend presentation change.

## Studio, Atlas, and Bot Builder CSS polish — 2026-12-18

- Added scoped SaaS styling for Creative Projects buttons, file inputs, fieldsets and task cards; Atlas execution and prompt proposal buttons; and Telegram Bot Builder controls. React logic was unchanged.
- `npm run build` and `git diff --check` passed. Broader tests and lint were skipped for this CSS-only task. V1 was untouched.

## Atlas sidebar and workspace UI polish — 2026-12-18

- Restyled the recurring schedule and research source forms, Content Bank navigation and idea cards, Draft Studio upload and publication controls, and Virtual Office roster. Kept existing routes, API calls and submission safeguards.
- Atlas now reuses one empty untitled conversation and removes duplicates during the localStorage upgrade. The active empty conversation is retained when present, along with every titled conversation and nonempty draft.
- `npm run build:all`, `npm run lint` (0 errors), `git diff --check`, and all 125 backend tests across 31 suites passed. Python-driven checks passed for 7 TypeScript/TSX files and 5 UI assertions. Five Atlas store scenarios passed with mocked localStorage.
- Browser and live integration checks were skipped. PostgreSQL integration was skipped because the changes are limited to frontend controls and localStorage. No database migrations were applied. V1 was untouched.

## Test-agent roster cleanup and Atlas local timestamps — 2026-12-18

- Verified the 12 active V2 agents and deactivated only `Test Copywriter 1797394975752`, `Approval Test 1797395483911`, and `Approval Test 1797395662952` with owner approval. The transaction verified 9 active agents and preserved all 5 prompt revisions linked to the test agents.
- Atlas serializes tool results and retrieved context for the model in `OWNER_TIMEZONE` (default `Asia/Tashkent`) with a numeric UTC offset. Persisted timestamps, API receipts, and scheduling logic are unchanged. AGY auto mode was blocked by sandbox permissions, so the change was applied directly.
- `npm run build:all`, `npm run lint` (0 errors), `git diff --check`, Python-driven syntax checks for 4 TypeScript files, and 128 backend tests across 31 suites passed. The tests include 3 timestamp cases covering default Tashkent, a negative offset, and UTC. PostgreSQL integration was skipped because the code change is confined to model input formatting. No PostgreSQL migrations, live model calls, or service restart were performed. V1 was untouched.

## Local editorial graphics and Instagram readiness — 2026-12-18

- Upgraded local square and portrait PNGs with themed gradients, a glass frame, sans-serif typography, brand badges and slide numbering. Long headlines and subtitles now shrink and truncate within the card. Chart, comparison, diagram, image and carousel rendering remain available.
- Local graphics use the locked draft topic, a short excerpt from the post, and brand metadata. Missing or stale visual briefs do not block local rendering. AI and source imports still require a current brief, and the default image provider list remains empty.
- Read-only V2 inspection found one Instagram draft with a ready active image and an automatic hold, plus three recent render failures with the former text-fit error. Zernio account lookup returned HTTP 200 and confirmed the configured Instagram target is active. No live post, image generation, production data mutation, or service restart was performed. AGY auto mode was blocked by permissions, so the code change was applied directly.
- Build, lint (0 errors), 132 backend tests across 31 suites, Python syntax checks for 4 files, and `git diff --check` passed. A sample rendered in 181 ms square and 174 ms portrait on this machine. The isolated PostgreSQL suite applied 45 migrations after verifying a fixture `pg_dump` backup. It passed 29 of 31 tests, including the no-brief Instagram graphic, draft asset safeguards, carousel/video export, and publication media checks. Agent Intelligence returned `DEFERRED` where the fixture expected `FAILED`, and Autonomous Office returned HTTP 201 where the fixture expected 403. V1 and the production database schema were untouched.

## Cloudflare Flux Schnell and local fallback — 2026-12-18

- Registered Cloudflare Workers AI Flux Schnell. AI requests require a confirmed zero-priced Workers Free subscription and are capped locally at 20 attempts per rolling hour. Cloudflare enforces the daily Free limit. Missing or unverifiable entitlement, absent current brief, or a Cloudflare failure can attach a local graphic as a rendered asset. Replay, asset revision checks and the Emergency Stop remain enforced.
- Existing credentials were preserved. Cloudflare account subscriptions returned HTTP 403 with code 10000. The local assets API confirmed AI generation is unavailable because it cannot verify zero overage. No live inference or publishing request was sent. AGY auto mode was blocked by permissions, so the implementation was applied directly.
- Build, lint (0 errors), 139 backend tests across 32 suites, Python syntax checks for 6 files, and `git diff --check` passed. All 3 selected PostgreSQL integration tests passed in a disposable database with a verified pre-migration dump. The full PostgreSQL suite was skipped for this task. V2 was restarted and `127.0.0.1:3000/web-ready` returned ready. V1 and the production schema were untouched.

## Google Flow Reels Studio — 2026-12-18

- Added owner-only Reels APIs and the Video Studio workflow for 8–64 seconds of Flow prompts, a shared visual anchor, sequential timecodes, a daily owner-local editorial idea, music direction, Uzbek narration and exact text character counts. The daily cache shares one router request for a local date during the lifetime of the service. Flow prompts are copied for external use.
- Added explicit ElevenLabs narration using Eleven v3 for Uzbek, a 600-character per-call limit and the existing verified quota and overage safeguards. Local FFmpeg normalizes the clips, previews the final two seconds as a Cold Open, mixes optional narration and music, and exposes the resulting MP4 through the owner API.
- A local FFmpeg smoke test assembled three 8-second fixtures with narration and music into a 26.000-second H.264/AAC MP4 at 1080×1920 and 30 fps. AGY auto mode was blocked by permissions and the implementation was applied directly. No live Flow, model, ElevenLabs or publishing calls were made during verification.
- Build, lint (0 errors), all 144 backend tests across 34 suites, Python syntax checks for 13 files, and `git diff --check` passed. All 3 selected PostgreSQL integration tests passed in a disposable database after verification of a pre-migration dump. The full PostgreSQL suite and browser tests were skipped. V2 was restarted and `127.0.0.1:3000/web-ready` returned ready. V1 and the production database schema were untouched.

## ElevenLabs Music in Reels Studio — 2026-12-18

- Added owner-only instrumental generation using `music_v2_5` beside the copyable Google Flow Music prompt. The UI shows estimated credits, previews the private MP3, and selects it for FFmpeg without uploading it again. Uploaded music remains selectable.
- Music checks the provider subscription and disabled overage before each request, caps the working budget at 10,000 credits, preserves half as reserve, and checks for twice the displayed estimate. Music and voice generation share the same in-process lock. The host has a key and `ENABLE_ELEVENLABS` is off. No settings were changed and no live ElevenLabs generation was attempted.
- Build, lint (0 errors), 152 backend tests across 34 suites, Python syntax checks for 10 files, and `git diff --check` passed. The selected owner-guard PostgreSQL test passed in an isolated database with a verified pre-migration dump. A local FFmpeg smoke test mixed a staged clip with a saved MP3. The full PostgreSQL suite and browser checks were skipped. V2 restarted and `127.0.0.1:3000/web-ready` returned ready. V1 and the production schema were untouched.

## Real Video Remixer — 2026-12-18

- Added a Remixer tab beside Google Flow and an owner-only `POST /api/video/remix` for uploaded or saved MP4 footage. The local pipeline exports 1080×1920 H.264/AAC at 30 fps with center crop or a sharp image on a blurred background, an optional manually selected 2–4 second Cold Open, UTF-8 SRT captions, a low-volume MP3 mix, and a literal-text watermark. The preview and download reuse the owner-protected media route. The Remixer accepts source clips up to 512 MiB and 180 seconds and requires no external AI or paid API.
- Verified both framing modes with FFmpeg. An 8.25-second fixture placed the selected source segment first and retained the correct Uzbek subtitle, watermark, and audio. AGY auto mode was blocked by permissions, so the implementation was applied directly.
- Build, lint (0 errors), 163 backend tests across 35 suites, Python syntax checks for 9 files, and `git diff --check` passed. Both selected PostgreSQL integration tests passed in a disposable database after verifying its pre-migration dump. The full PostgreSQL suite and browser checks were skipped. V2 restarted and `127.0.0.1:3000/web-ready` returned ready. V1 and the production database schema were untouched.
