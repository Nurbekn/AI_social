# AI OS V2 — Code Audit

Reviewed: 2026-12-14

## Scope and method

Reviewed the repository guidance and active product/architecture/feature docs, then inspected the application entry points, routing, shared components, Atlas and agent flows, stores, services, styles and project configuration. `AI-OS-V2-Documentation/` is a historical archive and was left unchanged. No V1 files were changed. No dependencies or backend services were added.

The active documentation had been nested in `src/docs/`, while the repository README and requested deliverables refer to root-level `docs/`. The active docs were moved to `docs/`; the historical archive remains untouched.

## Identified problems

- Several empty, unreferenced generic UI and utility files looked like implemented components but contained no implementation.
- Unused Vite starter stylesheet, React/Vite logo assets and the Vite favicon remained in the app.
- The browser title/language metadata still reflected starter defaults.
- Model preference types and option labels were repeated across Atlas and agent UI.
- Atlas and agent chats shared a model selector presentation but used feature-specific CSS ownership.
- The sidebar-collapsed token described a 64px icon rail even though the current design fully hides the sidebar.
- Progress documentation duplicated “Phase 01” and mixed current behavior with stale next steps.
- Active documentation was stored under the application source directory rather than the documented repository-level location.
- The source layout is nested (`src/src/` for most application code), which increases path confusion.
- Frontend local storage and catalog restrictions could be mistaken for secure/shared configuration unless their limitations are explicit.

## Removed files and reasons

Removed 17 empty, unreferenced generic stubs after checking for inbound references:

- `src/src/components/common/EmptyState.tsx`
- `src/src/components/common/ErrorState.tsx`
- `src/src/components/common/LoadingState.tsx`
- `src/src/components/common/PageHeader.tsx`
- `src/src/components/ui/Avatar.tsx`
- `src/src/components/ui/Badge.tsx`
- `src/src/components/ui/Dropdown.tsx`
- `src/src/components/ui/IconButton.tsx`
- `src/src/components/ui/Input.tsx`
- `src/src/components/ui/Modal.tsx`
- `src/src/components/ui/Select.tsx`
- `src/src/components/ui/Spinner.tsx`
- `src/src/components/ui/Switch.tsx`
- `src/src/components/ui/Tabs.tsx`
- `src/src/components/ui/Tooltip.tsx`
- `src/src/lib/cn.ts`
- `src/src/lib/formatDate.ts`

Removed unused Vite demo assets: `src/App.css`, `src/assets/react.svg`, `src/assets/vite.svg`, and the Vite-branded `public/favicon.svg` (replaced with an Orbit mark for AI OS). Preserved `src/assets/hero.png`, the custom `public/icons.svg`, and all planned feature pages/types/placeholders because their ownership or future use is not unambiguously obsolete.

## Refactored components and state

- Added `src/src/types/model.ts` as the shared source for model preferences and display labels; Atlas and agent model selectors now use it.
- Moved the common model selector styling to `components/common/common.css` and use the shared `.model-preference-selector` class.
- Removed the obsolete collapsed-width design token; the current sidebar behavior is full hide/show.
- Moved active documentation from `src/docs/` to `docs/` and aligned the root README links.
- Updated root HTML language, theme color, title and branded favicon reference.
- Kept the Atlas-first architecture, unified sidebar, Atlas workspace, Agent Builder, Prompt Studio and individual agent chats intact.

## Bugs and correctness issues addressed

- Avoided drift between duplicated model option lists and selector styles by sharing both preference metadata and common presentation.
- Fixed the missing local type import exposed by the final TypeScript build after model type consolidation.
- Removed an unused 64px collapsed-sidebar token that contradicted the actual full-hide behavior.
- Corrected stale Atlas documentation that described a single persistent draft and said sending was wholly disabled: conversations are persistent locally, and an optional plan request is enabled only when its API URL is configured. Planned actions remain unexecuted.
- Clarified that agent chat drafts/configuration are local UI data and that frontend restrictions do not enforce permissions.
- Rewrote progress documentation to remove duplicate phase numbering and distinguish implemented behavior from pending backend/browser work.

## Remaining technical debt

- The nested source tree identified in the initial audit has been flattened in the authorized final foundation cleanup below.
- The `/atlas/plan` client currently has no authentication or authorization implementation. A configured URL only enables a request; backend policy is essential before connecting it to sensitive data or tools.
- Atlas plans and agent settings/drafts are not synchronized or backed up. Browser local storage is not secure storage and may be cleared by the user/browser.
- No backend agent runtime, provider/model router, execution/approval/rollback lifecycle, or durable conversation history exists yet.
- Planned feature routes/pages still include placeholder states and several modules remain incomplete by design.
- Browser-level visual and interaction checks were not run during this audit.
- There is no usable Git metadata in this workspace checkout, so a Git diff/status review was unavailable; no Git commands that mutate history were run.

## Architecture recommendations

1. Implement and threat-model the Atlas planning API before wiring any execution tools. Authenticate users, authorize every tool, validate inputs and outputs, enforce side-effect boundaries, and return explicit lifecycle states.
2. Keep Atlas as the user-facing orchestration surface. Let optional manual screens inspect or adjust configurations through the same authorized backend operations rather than requiring them for normal workflows.
3. Define server-side contracts for agent configuration, conversations and plans before replacing local persistence. Keep credentials and permission enforcement out of browser state.
4. Add explicit approval, audit log, idempotency and rollback semantics before enabling external actions.
5. Keep future modules under the conventional `src/` structure and retain centralized navigation and shared components.

## Build and lint results

- Baseline before cleanup: `npm run lint` passed; `npm run build` passed.
- Final after cleanup and documentation changes: `npm run lint` passed; `npm run build` passed (`tsc -b` and Vite production build, 2,266 modules transformed).
- Automated browser UI checks: not run.

## Recommended next development step

Design and implement the authenticated, no-side-effect Atlas planning backend contract, then verify request validation and authorization before exposing any execution operation. Keep execution disabled until approvals, auditability and rollback behavior are defined.

## Final foundation cleanup — 2026-12-14

### Changes
- Moved all 73 files from `src/src/` directly into `src/`, verifying SHA-256 equality for each moved file. Merged the empty nested assets directory into the existing `src/assets/` without overwriting assets.
- Updated imports in `src/main.tsx` and `src/App.tsx` and all four CSS imports in `src/index.css`.
- TypeScript includes `src/` already; Vite and root HTML have no nested path references requiring changes. A source/config search found no remaining nested-path references.
- Preserved planned modules, routes, design tokens, unified sidebar and all stores. No local-storage keys, versions or data structures changed.
- The removed-file paths earlier in this report describe the historical pre-migration locations.

### Git investigation
`.git` contains no entries. `/proc/self/mountinfo` identifies it as a read-only tmpfs mount (`ro`, mode `555`). `git rev-parse --show-toplevel` fails because usable repository metadata is not visible. This evidence explains the current environment, but does not establish whether repository history exists elsewhere. Recovery requires access to the original Git metadata outside this restricted view. No initialization, permissions changes or metadata replacement was attempted.

### Validation
- `npm run build`: passed, including TypeScript and Vite (2,266 modules).
- `npm run lint`: passed.
- Production output matches the preceding audit build: CSS `index-BIY_NtXH.css`, JS `index-CJyrz98p.js` (unchanged hashes).
- HashRouter definitions were preserved byte-for-byte: Atlas index, `/agents`, `/agents/new`, `/agents/:agentId`, `/agents/:agentId/chat`, navigation-derived placeholder routes and wildcard redirect.
- Headless Chrome successfully loaded the root URL and returned rendered Atlas DOM with `data-theme="dark"`, the unified sidebar, command composer and model selector. A dedicated isolated browser profile was used, leaving the user profile untouched. The Node driver was denied access to `127.0.0.1:9237` with `EPERM`; subsequent multi-route Chrome subprocess checks failed with `setsockopt: Operation not permitted`. Full route interactions, draft persistence and visual verification therefore remain unconfirmed by browser automation.

### Remaining blockers
- Git history/status cannot be inspected until original metadata is accessible.
- Browser interactions need a smoke run in an environment that permits local debugging connections.
- Backend and runtime limitations listed above are unchanged; this cleanup adds no product capabilities.
