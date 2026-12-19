# AI OS V2 Architecture

## Atlas-First Architecture

Atlas is the intended primary control interface of AI OS. Users should be able to describe goals and problems in natural language, while Atlas coordinates authorized backend tools. Manual interfaces are optional inspection and control surfaces, not required workflows.

### Principles
- Conversation-first management and minimal manual interaction.
- Reuse deterministic backend functions; use AI where reasoning is required.
- Enforce identity, permissions, approvals and side-effect limits on the backend.
- Make execution status transparent and provide rollback where possible.
- Codex is reserved for approved software maintenance; no unrestricted self-modification.
- Preserve V1.

## Current frontend structure

The boot entry points are `src/main.tsx` and `src/App.tsx`. Application code now uses a conventional `src/` structure after the final foundation cleanup. Relative imports inside moved modules are unchanged; bootstrap imports and the CSS entry point reference the flattened paths. TypeScript already includes `src/`, and Vite uses the root HTML entry, so neither configuration needed a path change.

- `src/app/`: providers, application configuration and HashRouter routes.
- `src/layouts/`: desktop shell, header, unified sidebar and shared navigation data.
- `src/components/`: shared UI and common interaction components.
- `src/features/`: Atlas and agent experiences, with placeholders for planned modules.
- `src/services/`: authenticated frontend API clients for Atlas conversations and backend operations.
- `src/stores/`: persisted theme/layout preferences and feature state.
- `src/styles/`: design tokens, theme variables, global styles and utilities.

## State and data boundaries

- Zustand stores own client-side UI preferences and drafts.
- `localStorage` data is device-local and is not secure, authoritative or shared across users/devices.
- Model preferences represent user choices; they do not prove that a provider or model is available.
- Agent catalog restrictions are descriptive UI data. Backend authorization must enforce actual permissions.
- PostgreSQL stores Atlas turns, operation receipts, workflow state and approval decisions. The frontend uses those records to display progress.

## Routing and navigation

HashRouter keeps navigation compatible with a future desktop shell. `layouts/navigation.ts` is the shared source for navigation labels, paths, icons and search metadata. The unified sidebar persists its visibility preference and embeds Atlas conversation selection. Atlas remains the central workspace; agent pages remain optional control surfaces.

## Atlas request flow

`AtlasCommandPanel` sends the owner message to `POST /api/atlas/plan`. The backend authenticates the owner, records the turn idempotently and validates typed intents. Deterministic reads and eligible internal actions execute through application services. Consequential changes stage an approval with the expected current revision. Requests for a workflow plan or conversational reasoning use the Model Router and Quota Guardian.

The worker claims eligible workflow tasks from PostgreSQL and hands them to the existing agent runtime. Atlas reviews persisted text artifacts and can request a bounded revision. Dependencies reuse accepted artifacts through scoped retrieval. The existing publication service owns external effects, including policy checks, emergency stop, blackout windows and uncertain-outcome handling.

See [Atlas Command Engine](features/atlas-command-engine.md) for commands, execution limits and scheduling behavior.

## Planner read model

Planner is a read-only inspection surface backed by `GET /planner/tasks` on the configured Atlas API origin. It validates each returned task, fetches tasks for the selected day and cancels stale requests when the date changes. It does not create, schedule or update tasks. Atlas remains the control path for task management. Until an authenticated backend is available, the view reports that the Planner Engine is not connected.

## Market Intelligence

The Research module collects public evidence through explicit source adapters and maintains source cooldowns, URL identity and provenance in PostgreSQL. Market workflows snapshot that evidence before invoking the Research Agent, Trend Analyst and Content Strategist through the existing scheduler and Model Router. Atlas reviews their results, and accepted internal opportunities appear in the Market Intelligence workspace. Growth Lab data supplies observed audience summaries. See [Market Intelligence](features/market-intelligence.md) and [source adapters](features/market-source-adapters.md).

## Draft image assets

The creative module stores normalized PNG bytes and provenance in the V2 PostgreSQL asset table. Atlas and Studio share the same authenticated preparation service. A request ID and input fingerprint make replays idempotent. Successful activation and the draft publication revision update commit together under the draft row lock. Copy revisions remain separate, so a media-only edit preserves the associated visual brief. Publication resolves the active asset through the existing revision and media gates, with legacy draft PNGs still readable. Image preparation creates no publication intent.

## Growth and community intelligence

The authenticated Intelligence module extends ContentMetric with immutable publication-specific snapshots and nullable fields. Confirmed Publication and AgentRun records resolve attribution to a brand. Audience snapshots retain an account/source series. Growth Lab renders deterministic reports from those records, and interprets only explicit scoped requests through the existing model router.

Growth strategies are immutable proposal records with owner-controlled approval and a linked brand preference. Observational experiments associate existing publications and retain evaluated snapshot IDs. Community signals retain redacted summaries and stable discussion references, then reuse the Office Inbox, agent runtime and Content Bank. The existing scheduler owns growth reviews, Telegram count collection and experiment evaluation. Platform analytics opt-ins are independent of publication flags.

## Linux desktop release

Electron owns the production window and starts the compiled NestJS backend with a private runtime profile. Nest serves the Vite build and authenticated API from one loopback origin. The desktop verifies the configured PostgreSQL identity, complete Prisma migration checksums and catalog before showing the application. Desktop binding is independent of the development server.

A PostgreSQL session lock excludes concurrent current-version backends. The Electron process gives Nest a bounded shutdown window. A parent-liveness pipe also triggers shutdown when the desktop disappears unexpectedly. The scheduler and publication services retain their durable leases, automatic-work pause and external reconciliation rules.

Owner backup IPC is separate from the HTTP API. It invokes PostgreSQL client tools with fixed arguments, stores private validated archives, and exports passphrase-encrypted files. Restore targets an empty database and commits the recovered rows with automation and publication paused. See [desktop operations](features/desktop.md).
