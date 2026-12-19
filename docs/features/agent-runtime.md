# Agent Runtime

## Responsibilities
- Execute agent-specific AI tasks.
- Load current agent configuration.
- Apply model preferences.
- Protect provider quotas.
- Record execution history.
- Prevent duplicate requests.

## Runtime policies
- Subscription-first.
- No automatic paid fallback.
- No unauthorized external actions.
- No automatic retries.
- No inactive agent execution.

## Pending
- Virtual Office integration.
- Agent KPI tracking.

## Agent Intelligence Foundation

Every non-Atlas run assembles context before inference. The runtime records policy version, operating mode, policy and role revisions, the active prompt revision, included reference IDs, provider, model, completion status and compact tool audit events. The response contract includes a summary, text deliverable, verified input reference IDs, assumptions, uncertainties, a required role-specific self-check, blockers, suggested next action and optional handoff. Backend validation checks shape and reference membership. Deterministic workflow validators still validate actual artifacts. Tool providers never certify the truth of model-generated prose or self-checks.

A completed result describes text delivery. Proposed replies, handoffs and recommendations carry no execution authority. Blocked runs report unmet checks or prerequisites. Existing workflow consumers read `output` for the text payload. Historical runs retain their original shape and can have a null structured result.

The model can request one tool at a time through the JSON result protocol. The permission-checked Tool Registry exposes only `agents.get` for the current agent UUID. Strict argument validation rejects extra fields, foreign IDs and unknown tools. The runtime allows at most two tool requests and three inference calls. Tool output shares the retrieval budget. Follow-up calls stay with the first responding provider, go through the quota guardian, and defer if the provider becomes ineligible. An interrupted process can leave its recorded run in `RUNNING`; duplicate request IDs do not start a replacement inference.

Apply migration `20261216110000_agent_intelligence` after Task 01. Existing rows and prompt history are retained. Set `AGENT_RETRIEVAL_TOKEN_BUDGET` if a different retrieval bound is needed.


Opportunity production uses the normal quota-controlled runtime for both editorial agents. The runtime checks that the budget includes the brand, original source references, accepted upstream result and any revision feedback before spending provider quota. An insufficient context budget produces a visible blocker. The agents receive source excerpts and handoffs as untrusted data.

Designer visual-brief runs assemble draft excerpts and cited source data through the same retrieval budget as editorial runs. Required references must fit before inference. Each saved visual revision records the generating Designer run and the active system prompt revision. Owner brief and image prompt edits carry that provenance forward and use their own revision history.

## Per-agent model selection

Each agent stores an optional `modelId`. Empty values use the selected provider's configured default. Explicit GPT models are checked against the connected account model list; Gemini choices are restricted to eligible IDs in `GEMINI_MODEL` and the explicitly verified-free `GEMINI_FREE_MODELS` allowlist. Runtime requests keep explicit provider/model selection pinned and retain existing quota guards.

## Per-agent model selection

Each agent stores an optional `modelId`; empty values use the chosen provider's configured default. GPT model IDs are checked against the connected account. Gemini choices are limited to the funding-verified model and explicit `GEMINI_FREE_MODELS` allowlist. Provider requests retain explicit selection and quota guards.

## Workflow reliability

Workflow plan errors identify the invalid field or dependency. Criteria accept up to 3,000 characters so the built-in Market Intelligence plan fits. The runtime requests JSON output from Gemini for structured runs and allows one bounded correction when validation fails. Evidence IDs, tool permissions and role quality checks remain enforced. Workflow retries keep their existing attempt and lease limits.

Editorial strategy and copy tasks request their own structured deliverable schema. The runtime serializes editorial objects for existing downstream consumers. Atlas validates the same copy length and allowed citations before saving. Each task has its own bounded revision, so a revision to the editorial plan does not consume the copywriter's correction.
