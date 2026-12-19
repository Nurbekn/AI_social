# Operations Engine

## Memory
- Persistent brand-scoped memory.
- Owner-approved knowledge.
- Selected context retrieval.
- Memory archiving.

## Tasks
- Persistent scheduled jobs.
- Atomic execution claims.
- Manual agent execution.
- Execution status tracking.
- Pending job cancellation.

## Scheduler
- Local interval worker.
- Opt-in automatic RSS collection.
- Interrupted execution detection.
- No automatic paid inference.
- Bounded retry for quota-deferred workflow claims. Publication attempts retain their existing recovery rules.

## Task 03 scheduler

Atlas creates local-time research schedules and text-preparation workflows. The worker persists the next daily research occurrence after a known outcome. Workflow leases and events allow restart recovery, and an interrupted execution with an uncertain outcome requires inspection before retry. See [Atlas Command Engine](atlas-command-engine.md).

## Pending

- Account-bound autonomous execution.
- Suggested memory updates.

## Scoped agent memory

Owners can inspect, create, edit and remove entries in Prompt Studio or through the authenticated `/api/agent-runtime/memory` endpoints. Entries retain provenance, timestamps, a kind and optional agent and brand IDs. With neither ID an entry is shared team knowledge. With both IDs it is restricted to that intersection. Owner preferences are explicitly entered. Lessons and completed-work references can carry provenance or an artifact link in the note. Removing a note archives it and excludes it from retrieval. Existing brand notes and scheduled job selections stay supported, and job memory is passed as retrieved evidence.

## Autonomous Office

The scheduler persists one active occurrence per responsibility. Daily and weekly recurrence keeps the scheduled local wall time in its saved timezone. Ambiguous or nonexistent local times are rejected at creation and skipped during recurrence. After downtime, the current due internal occurrence can run once and recurrence advances to the next valid future slot. Interrupted idempotent jobs can recover up to the attempt limit. An uncertain publication is retained for reconciliation, and a publication more than 15 minutes late needs owner review. Planner shows persisted jobs and workflow tasks and can cancel eligible scheduled jobs. The local application backend or intended worker must be available.

Atlas creates office jobs from explicit schedules. Research collects enabled public sources. Opportunity discovery reuses the Research and Trend Analyst workflow, including evidence validation and Atlas review. Reserve preparation reuses fresh reviewed opportunities through Content Strategist and Copywriter. A creative schedule requires a saved project and dispatches to the existing carousel or Video Editor storyboard workflow. Growth review uses recorded publication metrics and Community review uses the available audience records. Reports use only recorded assignments, outcomes, drafts, creative projects, approvals, opportunities, provider state and audience observations. Atlas aggregates them deterministically, with bounded workflow revisions handled by the existing workflow runner.

Both modes allow internal work within the brand's settings. Automatic publication requires the global approved Autonomous policy and deployment flags, an eligible destination and an unchanged draft revision, and an Autonomous, unpaused brand if configured. For those brands it also requires completed editorial production review and unchanged reviewed copy. Owner draft holds, blackout windows, freshness and daily limits apply at the relevant backend gates. Emergency stop and office pause prevent new automatic claims. Outbound work already accepted by a transport is reconciled through the publication recovery panel.

Configure reserve size, platform, freshness, preferred formats, topic priorities, long-window preference and the daily workflow and publication budgets in Virtual Office. Format, topic and long-window preferences rank fresh eligible opportunities. The long-window preference is a proxy for reuse potential. Copy review and publication readiness are distinct milestones. Drafts in the reserve may need compatible media and publication preflight.

### Atlas commands

- `Bugun agentlarim nima qilyapti?` and `Nega Research Agent ishlamayapti?` inspect recorded activity and blockers.
- `Content Bankda nechta tayyor post bor?` inspects the brand reserve. Identify the brand when the workspace has multiple brands.
- `Har kuni ertalab yangiliklarni o‘rgan.` schedules collection. `Ertaga uchta post tayyorla.` uses 10:00, 14:00 and 18:00 local time unless explicit times are provided.
- `Menga har kuni ertalab qisqa hisobot ber.` schedules a daily briefing. `Schedule weekly review YYYY-MM-DD HH:MM` schedules the weekly review.
- `Schedule office creative YYYY-MM-DD HH:MM once BRAND_ID: PROJECT_ID` schedules preparation on an existing project. The same structured syntax supports `research`, `briefing`, `meeting`, `opportunities`, `reserve` and `event`.
- `Yakshanba kuni avtomatik post chiqmasin.` adds the next Sunday blackout. Use the authenticated office API for a custom range with explicit timestamp offsets.
- `Barcha avtomatik ishlarni vaqtincha to‘xtat.` pauses automatic work. `Resume automatic work` clears the office pause.
- `Onboard brand NAME: Audience: ...; Tone: ...; Topics: ...` saves a proposal. Include purpose, platforms, editorial boundaries and other guidance in the description. `Approve brand proposal ID` explicitly saves the new Brand DNA and Copilot settings. The owner chooses the new brand's schedules.

The Office service reuses PostgreSQL `ScheduledJob`, `WorkflowPlan`, `WorkflowTask`, `AgentRun`, Content Bank and publication records. Provider output uses the existing subscription-first and verified free routing, cooldowns and bounded retries. Quota reserve visibility depends on the configured provider. Outlook beyond the explicitly scheduled responsibilities and owner-approved workflows remains limited to recommendations.
# Workspace setup and scheduled research

New workspaces start with the AI office paused. Resuming the office and enabling
automatic publishing require completed setup. Scheduled research uses the
persisted workspace interval (3–6 hours) and claims each due window in the
AutomationPolicy row; manual collection remains available through `collect()`.

Setup persists the selected publish times and exposes a database-backed wizard
at workspace entry. The setup check verifies configured channels, an eligible
AI provider, enabled research sources, scheduler readiness, and pending work.
Starting creates or revises one brand, its office settings and scheduled jobs
inside a transaction, records the setup state and unpauses the office. Copilot
is the default; Autonomous requires its deployment gate and remains subject to
publishing target, scope, risk, freshness and approval checks. Text-only
publishing is opt-in for Telegram. Existing brand agents and prompts are
retained.

Automatic local rendering is separately opt-in. Its scheduler only considers
fresh, office-managed drafts with completed editorial review, evidence URLs,
no publication or media, and no earlier image attempt. It rechecks workspace,
brand and draft eligibility before and after rendering so pause, policy changes
or an owner-supplied image prevents the renderer from replacing the draft.
Content Strategy now selects text, image, carousel or video based on editorial
value. Text-only Telegram delivery requires both the explicit setup option and
an opportunity marked `text`; carousel/video items are excluded from generic
single-image rendering and automatic publication until they have a completed
Studio media task. The setup wizard uses a full-screen layout until Start.

Brand Strategy is included in an agent's system context after the immutable
runtime security prompt. Brand topics in the structured context are capped at
20 to match brand validation limits.

Atlas also loads the active setup brand and inserts the same strategy after its
system prompt. The strategy keeps brand DNA separate from each agent's
professional role and editable prompt, while repeating the permission and
execution boundaries for Atlas's director workflow.

Scheduled publication claims each brand, platform, local day and configured
time once in PostgreSQL. It only considers reviewed, current, media-ready drafts
inside the 15-minute window. A missed or uncertain slot is not retried. Urgent
opportunities are prioritized for preparation and held for owner review; the
Inbox notice can open or archive the draft. Optional Telegram owner alerts use
`TELEGRAM_OWNER_CHAT_ID`, which must identify a verified private bot chat.

The central scheduler owns automatic research collection. Market workflows use
stored research evidence and do not trigger a parallel scheduled collection;
manual Research API collection remains available. Telegram and Instagram
Community Managers also require completed workspace setup in addition to their
existing pause, emergency-stop, account and brand checks.

For the Setup brand, the scheduler derives a positive daily workflow budget from the configured post slots, one scheduled opportunity workflow and the configured research interval. This applies to existing Setup schedules and newly configured ones. A saved zero budget continues to pause automatic workflow creation.

For an active Setup office, the scheduler seeds an Inbox briefing at 18:00 each day and a weekly review on Monday at 09:00 in the owner timezone. Existing equivalent recurring jobs take precedence. These reports use stored activity, feedback and measured outcomes without AI inference. Telegram and Instagram metrics with no observations stay absent, and observed zero remains visible.
