# AI OS V2 backend

NestJS and Prisma serve the React application under `/api`. The backend listens on loopback by default. The Vite development server proxies `/api` to the backend.

## Build and verify

Use Node 22.22 or a supported newer LTS release, the committed npm lockfiles, and PostgreSQL 16 binaries for the database checks. The `PG_BIN` override points to the directory containing `postgres`, `initdb`, `pg_isready` and `createdb`.

From the repository root:

```sh
npm ci
npm run build
npm run lint
cd backend
npm ci
npm run build
npm run lint
npm test -- --runInBand
npm run test:e2e
npm run test:sql
npm run test:postgres
```

- Backend build generates the Prisma client using a dummy datasource. It can run without a backend env file or database connection.
- Lint is read-only. The separate `npm run format` script writes formatting when invoked explicitly.
- Jest runs the HTTP suite in a native Node subprocess so ESM dependencies resolve with Node 22. This suite sends serialized HTTP through Node and Express in memory and exercises Nest’s production route prefix, auth guard and validation pipes. External HTTP is replaced with fixtures. Provider SDK and CLI integrations are stubbed.
- `test:sql` creates a disposable PostgreSQL cluster in single-user mode. It applies every migration and checks the historical publication backfill.
- `test:postgres` creates a fresh temporary cluster on a private Unix socket, runs `prisma migrate deploy` and `prisma migrate status`, then runs the same HTTP cases with the real Prisma client. Use this as the integration gate on a host with Unix socket access. Both DB runners use their own temporary data directories. Application DSNs, credentials and provider sessions are excluded.
- For schema validation without loading the application env, use `DOTENV_CONFIG_PATH=/dev/null DATABASE_URL=postgresql://unused:unused@127.0.0.1:1/unused npx prisma validate`.

## Local development

Provision a dedicated local development database and create `backend/.env` from `.env.example` if the file does not exist. Store the local database URL and a private 64-character lowercase hexadecimal owner token in that file. For an existing installation, back up the database and stop the backend before applying migrations. Apply migrations with `npx prisma migrate deploy` in `backend/`, then run `npm run build` and `npm run start:prod`. Use `npm run prisma:generate` before a first `npm run start:dev`. Run `npm run dev` from the repository root for the frontend.

Publishing and the automatic scheduler require explicit opt-in. Keep `ENABLE_TELEGRAM_PUBLISHING`, `ENABLE_ZERNIO_PUBLISHING`, `ENABLE_AUTONOMOUS_PUBLISHING` and `ENABLE_LOCAL_SCHEDULER` off in routine development. The default DB policy is Copilot with automatic publication off. Existing authorized policies retain their settings during the migration.

## Publication operations

The endpoints below require the local owner session.

| Endpoint | Behavior |
| --- | --- |
| `GET /api/publishing/policy` | Current policy revision and emergency stop state. |
| `PATCH /api/publishing/emergency-stop` | Set `stopped: true` immediately. Resume with `stopped: false` and the current `expectedRevision`. Resume leaves automatic publishing off and old scheduled job revisions stale. Settings and Automation use this endpoint. |
| `GET /api/publishing/history` and `GET /api/atlas/inbox` | Inspect publication state and the most recent attempts, including active and uncertain delivery. |
| `POST /api/publishing/history/:id/reconcile` | Instagram uses Zernio read-only lookup by the provider’s post ID or exact attempt reference. A Telegram owner supplies `telegramMessageId` after verifying the post in the target channel. An unknown or ambiguous outcome stays uncertain. |
| `POST /api/publishing/history/:id/retry` | Pass the latest failed `attemptId` that is marked retryable. The draft must still match the original revision, the platform must be enabled, and current stop and quota gates apply. A retry is an explicit owner action. |

A publication intent remains unique for its draft, platform and target. Each actual attempt has its own stable ID and lease. The configured cap is one shared rolling 24-hour window across manual and automatic publication attempts on both platforms. A reservation is released when the service can establish that no post submission started. Positive and uncertain attempts consume a slot, as do explicit provider rejections after submission. The stop applies to new publication submissions and Zernio media writes. In-flight work and read-only reconciliation remain observable. Provider error payloads, tokens and media URLs are excluded from audit events.

Zernio v1 receipt recovery uses the supported post lookup endpoints, and the exact attempt reference complements the request idempotency header. The Telegram Bot API send receipt provides the message ID. For a lost receipt, the owner verifies delivery in the channel before recording that ID. [Zernio create post](https://docs.zernio.com/posts/create-post) · [Zernio get post](https://docs.zernio.com/posts/get-post) · [Telegram sendPhoto](https://core.telegram.org/bots/api#sendphoto)

See the [Phase 0–1 verification record](../docs/audit/PHASE-0-1-RESULT.md).

## Task 03 migration and worker

Apply `20261216120000_atlas_orchestration` using `npx prisma migrate deploy` against the dedicated V2 database before starting the updated backend. Run `npx prisma migrate status` to confirm the migration, then deploy the backend and frontend builds together. This adds workflow plans, tasks and events, Atlas execution receipts, approval payloads, daily research recurrence and blackout records. It does not rewrite existing prompts, memories or agent identities.

Set `OWNER_TIMEZONE` to the owner's IANA timezone if different from the `Asia/Tashkent` default. Enable `ENABLE_LOCAL_SCHEDULER=true` only on the intended V2 worker when automatic internal workflows and scheduled jobs should run. Keep existing publication feature flags and the database policy at their intended settings. An Atlas prompt replacement or rollback requires a separate owner approval.

## Task 04 migration and sources

Back up the V2 database and stop the backend before running `npx prisma migrate deploy` and `npx prisma migrate status` from `backend/`. Task 04 adds `20261216130000_market_intelligence`. Existing research items, prompts, brands and publication records are preserved. The migration enrolls the three baseline public feeds. Deploy the V2 frontend and backend together.

Under the authenticated Market Intelligence workspace or through Atlas, add public sources, validate them, then enable them. Local event entries require the owner-provided evidence URL and an independent `YYYY-MM-DD` event date. Source metadata and Brand DNA research preferences are owner-editable. See [source adapter setup and restrictions](../docs/features/market-source-adapters.md).

Use `OWNER_TIMEZONE` for recurrence and editorial windows. Set `ENABLE_LOCAL_SCHEDULER=true` on the intended worker to execute scheduled collection and queued Atlas workflows. Leave publishing flags unchanged for research-only deployments. `RESEARCH_TOOL_LIMIT` controls the Research Agent tool loop. All inference uses the existing provider eligibility and quota settings.

### Task 05.1 migration and worker

Apply `20261216140000_content_production` to the V2 database before deploying the backend. It extends the existing draft table with nullable media and designer fields and adds the opportunity, language, source IDs and unique production task reference. Use the existing local scheduler and quota settings to process opportunity drafts. See [Atlas commands](../docs/features/atlas-command-engine.md).

### Task 05.2 migration

Apply `20261216150000_visual_briefs` to V2 before deploying the backend. It creates the visual brief revision table and indexes draft-linked workflows. To run selected PostgreSQL cases, build first and pass `--test-name-pattern=<pattern>` to `node scripts/test-postgres.cjs` from `backend/`.

### Task 05.3 migration

Apply `20261216160000_draft_image_assets` to V2 before deploying the backend. It adds the asset table and initializes separate copy revisions from existing draft revisions. Stored legacy PNGs remain readable. No production image provider ships enabled. See [provider eligibility](../docs/features/provider-management.md#image-provider-eligibility).

## Task 05 creative studio migration and worker

1. Retain V2's owner bearer token, database and existing provider settings. Back up PostgreSQL and the backend's `storage/studio` together when Studio contains user media.
2. Run `npx prisma migrate deploy` from `backend/` against the intended V2 database. The additive `20261216170000_creative_studio` migration follows the Task 05.3 image migration.
3. Build the backend and frontend. If the creative catalog agents are missing, run `node dist/src/agents/seed-catalog.js` from `backend/`. The initializer preserves existing agents and prompt revisions. Restart the V2 application. Serve Studio on the existing same-origin `/api` proxy. Authenticated range preview uses a short-lived project-scoped media cookie.
4. Install FFmpeg and FFprobe with libx264, AAC, libass and drawtext plus DejaVu Sans fonts. Enable `ENABLE_LOCAL_SCHEDULER=true` to process queued tasks. Upload authorized footage or copy it into `backend/storage/studio/inbox`. Use a safe basename with an MP4/MOV extension for footage and an MP3 extension for voiceover. The backend process needs access to the inbox and write access to the private Studio storage tree.
5. Optionally install `whisper-cli` and set `STUDIO_WHISPER_MODEL`. Keep live audio and unverified media providers disabled.

Limits include 512 MiB per source, four hours per source, one hour for optional local transcription, 16 MiB per voiceover, 180 seconds and 256 MiB per video export, and one leased Studio media task at a time. Exports reserve disk space, constrain FFmpeg threads/time and clean intermediate files. Monitor disk usage and back up media with the database. Interrupted attempt outputs are discarded on lease recovery. Referenced asset histories, successful exports and audio caches persist.

## Task 05.8 operational startup

Verify that the database name is `ai_os_v2` and that its mapped port belongs to the V2 PostgreSQL container. The V2 Compose file allocates a loopback port dynamically. Use `docker compose port postgres 5432` for a Compose-managed database and configure that port in `DATABASE_URL`. Back up the database and private Studio storage before migrations. Apply pending migrations from `backend/`, including `20261216180000_publication_media`, then build and run `node dist/src/agents/seed-catalog.js` from that directory to initialize missing catalog records.

Start the backend with `npm run start:prod` from `backend/` and the frontend with `npm run dev` from the repository root. If the default frontend port is occupied, use `npm run dev -- --port 5178`. Unlock the same-origin backend in Settings with the owner token. Enable the local scheduler only when ready to process existing queued work. Publication flags and provider confirmation remain independent of scheduler enablement. [Media preparation](../docs/features/publishing-integration.md) · [Provider confirmation](../docs/features/provider-management.md)

## Task 06 Autonomous Office

Back up the V2 database, then apply `20261216190000_autonomous_office` with `npx prisma migrate deploy` from `backend` before starting the new build. The migration adds brand office settings, schedule identity and recurrence metadata, persistent Inbox and onboarding records, and draft hold support. Existing automation settings are retained.

Set `OWNER_TIMEZONE` to the owner's IANA timezone and set `ENABLE_LOCAL_SCHEDULER=true` on the intended worker when scheduled work should begin. `OFFICE_WORKFLOW_CONCURRENCY` accepts 1 or 2. The local application or intended worker must remain running to execute work. Configure a brand, review its activity budget, and schedule its responsibilities from Atlas. Publication and provider opt-ins remain governed by their existing configuration and approval flow.

Run disposable verification with `npm run test:postgres`. See the [Office operating guide](../docs/features/operations-engine.md#autonomous-office).

## Task 07 Growth and Community Intelligence

Back up V2 and deploy `20261216200000_growth_community_intelligence` with `npx prisma migrate deploy` from `backend` before starting the new build. Task 06's migration must be present. Existing metrics and reply records remain readable.

Manual verified metric and feedback imports require an owner session and a configured Brand DNA where applicable. For optional Telegram member counts, set `ENABLE_TELEGRAM_AUDIENCE_METRICS=true` and `TELEGRAM_ANALYTICS_BRAND_ID` to the single brand that owns the configured Telegram channel. For optional Instagram post analytics, set `ENABLE_ZERNIO_POST_ANALYTICS=true` and `ZERNIO_ANALYTICS_BRAND_ID` to the brand that owns the configured Instagram account. These flags default to disabled. Configure authorized credentials through the existing backend settings.

With the local worker enabled and available, use Atlas `schedule office growth-review YYYY-MM-DD HH:MM weekly BRAND_ID`, and optionally `growth-analytics` for Telegram or `growth-experiments` for observations. Growth reports and analysis can also be requested on demand. Community drafts require a brand response policy. Automated community transport is unavailable.

## Task 08 Linux release

The desktop checks that the live V2 database exactly matches the bundled 26-migration ledger and the expected nine-agent catalog. The actual V2 installation received `20261216190000_autonomous_office` and `20261216200000_growth_community_intelligence` after an independently restored backup was validated. Task 08 adds no migration.

For new and existing installation procedures, matched-client backups, confirmation-based recovery, and the persistent media path, see the [Linux desktop guide](../docs/features/desktop.md).

[Configuration inventory and workstation audit](../docs/CONFIGURATION.md) records the supported environment variables and remaining configuration gaps.
