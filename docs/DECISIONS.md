# Architecture decisions

## 2026-12-14 — Conventional source structure

Flatten application modules from `src/src/` into `src/` following the authorized final foundation cleanup. Keep feature boundaries, shared component ownership, routes and storage contracts unchanged. Update bootstrap and stylesheet entry imports; retain existing TypeScript/Vite configuration because it already targets `src/`.

Git metadata recovery is deferred: the environment presents `.git` as an empty read-only mount. Do not initialize or overwrite repository metadata without owner confirmation.

## 2026-12-16 — Atlas control and durable workflows

- Use the existing owner conversation endpoint for deterministic commands, clarification, approvals and inference. Persist execution receipts alongside the corresponding turn.
- Put validated text workflows in PostgreSQL and execute them through the existing scheduler and agent runtime. Use leases and claim IDs for concurrency, and review persisted artifacts before releasing dependents.
- Reuse prompt revision history and the Approval Engine for activation and rollback. Bind publication policy approvals to the current revision and recheck the publication gates on execution.
- Interpret owner scheduling in the configured local timezone. Apply publication blackout windows in the existing publication authorization path.

## 2026-12-16 — Shared market intelligence

- Extend the existing Research module and evidence table with verified source configuration, bounded public transport, cache state and provenance.
- Put deterministic evidence collection at the start of the existing Atlas workflow and retain its snapshot through agent analysis and provider deferral.
- Keep reviewed opportunities internal. Use source-backed dates, brand revision checks and recent publication evidence to guide recommendation persistence.

## 2026-12-16 — Opportunity drafts

- Use the existing durable Atlas scheduler for Content Strategist and Copywriter, with Atlas reviewing each handoff and one revision shared across both stages.
- Reuse the reviewed opportunity's saved source snapshot and bind production to the current Brand DNA revision. Validate artifact shape, channel length and citations before review.
- Save accepted copy and the completed task in one transaction. Uniquely key the existing draft record by its production task and require media at the publication boundary.

## 2026-12-16 — Visual brief revisions

- Store creative intent as revisioned text on the existing draft, with immutable Designer prompt provenance and explicit source-media references.
- Commit Atlas acceptance and its new revision together under the draft lock. Reject a save when the draft, Brand DNA, or preceding visual revision changed.
