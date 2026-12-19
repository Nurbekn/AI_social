# AI OS V2 — Phase 0–1 result

Date: 2026-12-16. Baseline: the existing V2 worktree, including its untracked backend. Implementation follows stages 0 and 1 of the [audit roadmap](IMPLEMENTATION-ROADMAP.md). V1, application env files and existing databases were outside the write/test scope. Providers were mocked for all runtime tests.

## Implemented

- **Reproducible build.** Backend build generates Prisma using a dummy datasource. Backend lint reads TypeScript and the new CommonJS test tooling. The HTTP suite shares the production API prefix and validation configuration. Jest starts the suite through native Node to support the installed ESM dependencies on Node 22.
- **Offline verification.** The HTTP suite exercises real Node HTTP parsing, Express routes, Nest guards and pipes, and the publication services. The default database fixture serializes transactions in memory. A separate PostgreSQL runner uses a new private cluster, migrates via Prisma, and runs the same scenarios with the real client. A single-user PostgreSQL runner verifies the SQL and data preservation without sockets.
- **Emergency Stop.** Owner-authenticated, audited, database-backed stop in Settings and Automation. It blocks new Telegram sends and Zernio media and post requests. Stop disables automatic publishing and advances the policy revision. Resume is revision-bound and leaves automatic publishing off.
- **Durable delivery state.** `PENDING → PUBLISHING → PUBLISHED / FAILED / UNCERTAIN`. Each intent is unique on draft/platform/target. Attempts have an ordered identity, a database lease and an audit trail. Repeating a request returns the existing intent. An explicit retry checks the latest failed attempt and preserves the original target and draft revision.
- **Final gate and quota.** The owner policy row serializes claims and quota reservations. One publication attempt can hold the worker lease at a time. Dispatch re-checks live flags, provider account rights, draft revision, policy revision and stop state. Policy and draft locks cover request initiation. The provider response is awaited outside the transaction. The rolling 24-hour cap covers all publication attempts on both supported platforms. Confirmed pre-submission failures release the slot.
- **Recovery and reconciliation.** Expired pre-submission leases become retryable failures. Expired armed leases become uncertain. The scheduler preserves live leases on restart and coordinates automatic claims through a PostgreSQL transaction lock. Zernio returns a provider ID when available and supports exact attempt-reference lookup when the response was lost. No match or multiple matches stays uncertain. Telegram lost receipts require owner verification. Atlas Inbox displays pending, publishing, failed and uncertain attempts.
- **Migration behavior.** Original publication rows are preserved. Old `UNKNOWN` and in-flight rows become `UNCERTAIN`. Historical attempts are backfilled conservatively and are ineligible for retry by default.

## Verification

Node 22.22.1, npm 9.2.0, PostgreSQL 16.15 and Prisma 7.10.1.

| Command | Result |
| --- | --- |
| Root `npm run build` | Exit 0. TypeScript and Vite production build, 2,309 modules. |
| Root `npm run lint` | Exit 0. |
| Backend `npm run build` in a clean temporary copy | Exit 0. Copied source excluded `.env`, `dist` and the generated client. Prisma generation and Nest build succeeded with installed dependencies. |
| Backend `npm run lint` | Exit 0. No source rewriting. |
| Backend Prisma `validate` with a dummy DSN | Exit 0. Schema valid. |
| Backend `npm test -- --runInBand` | Exit 0. 9 suites and 25 tests passed. |
| Backend `npm run test:e2e` | Exit 0. 1 Jest launcher test and 15 native HTTP scenarios passed, 0 failed, skipped or cancelled. |
| Backend `npm run test:sql` | Exit 0. 15 SQL migrations on a new PostgreSQL cluster. Three synthetic historical publication records survived. Two were mapped to uncertain, one remained published, and three attempt records were backfilled. |
| Backend `npm run test:postgres` | Blocked in this workspace. PostgreSQL 16 cannot bind its temporary Unix socket because the sandbox returns `Operation not permitted`. The approved-prefix escalation attempt was rejected by the automatic approval policy. Prisma deployment history and live multi-connection tests remain unverified. |

Offline scenarios cover auth, DTO validation, disabled providers, platform permission and target checks, duplicate and concurrent requests across two Nest instances, daily limit, safe retry, restart and lease recovery, policy and draft edits, stop before and during submission, queued jobs after stop/resume, and Zernio receipt and exact-reference reconciliation. The HTTP fixture tests do not establish PostgreSQL lock behavior across real connections. No live provider or browser UI acceptance was run.

## Changed files

| Area | Files |
| --- | --- |
| Build and setup | `backend/package.json`, `backend/eslint.config.mjs`, `backend/scripts/generate-prisma.cjs`, `backend/src/bootstrap.ts`, `backend/src/main.ts`, `backend/src/app.module.ts`, `backend/README.md` |
| PostgreSQL | `backend/prisma/schema.prisma`, `backend/prisma/migrations/20261216094000_publication_safety/migration.sql`, `backend/prisma/migrations/20261216094100_publication_pending_default/migration.sql` |
| Publishing | `backend/src/publishing/autonomy.service.ts`, `delivery.ts`, `instagram.service.ts`, `publishing.controller.ts`, `publishing.dto.ts`, `publishing.module.ts`, `publishing.service.ts`, `telegram.service.ts` |
| Scheduler and Inbox | `backend/src/operations/jobs.service.ts`, `backend/src/operations/scheduler.service.ts`, `backend/src/atlas-command/office.service.ts`, `src/features/inbox/InboxPage.tsx`, `src/features/inbox/PublicationInbox.tsx` |
| Settings | `src/features/system/SystemPage.tsx`, `src/features/system/EmergencyStop.tsx`, `src/services/publishingApi.ts` |
| Tests | `backend/scripts/test-postgres.cjs`, `backend/test/app.e2e-spec.ts`, `backend/test/app.e2e.cjs`, `backend/test/http-fixture.cjs`, `backend/test/publication-db.fixture.cjs` |
| Progress | `docs/PROGRESS.md`, `docs/audit/PHASE-0-1-RESULT.md` |

## Release gate and next phase

Run the documented PostgreSQL integration gate on a socket-capable host before enabling any publishing. The system retains Telegram uncertainty when there is no positive channel evidence, and Zernio uncertainty when status lookup is ambiguous. Automatic replay is disabled for uncertain work. Current supported publication types remain Telegram and Instagram photos. Provider acceptance requires a separately authorized test target. [Telegram Bot API](https://core.telegram.org/bots/api#sendphoto) · [Zernio create post](https://docs.zernio.com/posts/create-post) · [Zernio get post](https://docs.zernio.com/posts/get-post)

Next, implement roadmap stage 2 using a read-only V1 snapshot and an idempotent dry-run importer. Verify source IDs, media checksums, privacy scope and historical states. Imported deliveries and jobs should stay out of outbound queues until reviewed.
