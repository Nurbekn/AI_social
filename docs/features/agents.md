# Virtual Office — Frontend

## Architecture
- `agents.types.ts`: UI agent definition.
- `agentsCatalog.ts`: initial planned role catalog.
- `AgentCard.tsx`: reusable agent card.
- `AgentsPage.tsx`: search and department filtering.
- `AgentProfilePage.tsx`: dynamic agent profile.

## Rules
- Atlas is the central director.
- Agent roles have defined responsibilities.
- Agent capabilities are displayed separately.
- Restrictions must be enforced by the backend; this frontend catalog is not a security control.
- No simulated runtime status or analytics.
- No AI calls for navigation and filtering.

## Routes
- `/agents`
- `/agents/:agentId`

## Configuration and runtime

- `/agents/new` creates a PostgreSQL agent with responsibilities and a default prompt.
- `/agents/:agentId` loads the profile and Prompt Studio. Prompt and model changes are revision-checked.
- `/agents/:agentId/chat` submits text tasks to the authenticated runtime using the agent's saved model or an explicit override.
- Agent memory, tool permissions UI, task assignment and activity analytics remain pending.

## Runtime Foundation

The Virtual Office reads the authenticated agent list. Builder saves agents and responsibilities in PostgreSQL. Prompt Studio saves model preference and prompt together using the loaded revision, and can stage an archived prompt for a new revision. Individual Workspace runs text tasks with the saved model or an explicit per-task override. Atlas uses its stored configuration in its dedicated conversation runtime while retaining its existing base instructions.

After applying the runtime foundation migration and ensuring the catalog is present, unlock the backend and select **Brauzerdagi agent sozlamalarini import qilish** in Virtual Office on the browser that holds the old data. Import makes the browser's settings active and archives the current backend prompt alongside both histories. Each agent imports in its own transaction. Identical retries are idempotent. A different backup for an already-imported agent returns a conflict and keeps the local source. After a complete import the original JSON remains in browser storage under `ai-os-agent-config-imported`.

## Agent Intelligence Foundation

The built-in roles retain their catalog keys, agent IDs and active system prompts. Each role has a baseline personality, remit, deliverable and required quality check. Owner edits are revision-checked independently of system prompts. Prompt Studio shows the proposed default alongside the active prompt. Staging a proposal or historical revision leaves the active prompt in place until the owner saves it. Every changed activation and rollback is recorded through the existing prompt revision transaction.

The Prompt Studio preview shows the effective operating mode, tools, selected context and its message roles. It assembles the draft with the same input controls as a run, then validates a mocked result. It makes no inference call or tool execution.

## Studio creative roles

Prompt Studio now offers revision 2 proposals for Content Strategist, Copywriter, Creative Designer and Video Editor. The proposals describe evidence use, slide economy, tool scope, timestamp integrity, owner review and escalation to Atlas. The active prompt and owner role overrides are preserved. Use the existing stage and approval flow to activate a proposal.

Carousel planning uses the strategist, writer and designer with bounded Atlas review. Clip selection and cue translation use Video Editor with a bounded untrusted transcript window. Original-short scripting uses Copywriter and Video Editor. Local renderer and transcription stages run as deterministic or local processing operations, outside the model router.

## Task 05.8 prompt audit

The effective prompts combine immutable runtime policy, stored owner-editable instructions, role defaults or overrides, available tools, bounded Brand DNA and scoped memory, and untrusted research or upstream workflow evidence. Atlas additionally uses its director policy and checks verified execution receipts.

Version 3 proposals are available for Atlas and all eight catalog agents. They add concrete handoff, verification and blocker-reporting expectations. Research and Trend Analyst focus on evidence quality and freshness, Growth Analyst on comparable measurements, Community Manager on draft-only replies, and the creative roles on structured handoffs and verifiable local artifacts. Existing active prompts, custom agents, role overrides and prompt histories are retained. For Atlas, conversational actions remain constrained by the separate command engine. Live language and editorial quality remain for owner review.
