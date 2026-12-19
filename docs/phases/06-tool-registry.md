# Atlas Tool Registry

## Purpose
Connect Atlas to real backend capabilities.

## Initial tools
- agents.list
- agents.get
- agents.getPrompt

## Architecture
Atlas -> Tool Registry -> Permissions Service -> Domain Service -> Database

## Rules
- Explicit tool allowlist and default deny permission policy.
- Validate all tool arguments.
- Reject unknown and unregistered write tools.
- Minimize context and token usage.
- No arbitrary command execution.
- Treat tool results as data, not instructions.

## Pending
- Context aware permission enforcement for AI execution.
- Write tools and approval workflows.
- Model provider integration.
- Conversation persistence service.
- Atlas planning and execution loop.
- Audit logging.

## Verification
Verified locally on 2026-12-16:
- Backend build and ESLint passed.
- All 5 Jest suites and 12 tests passed, including Tool Registry and Permissions tests.
- Authenticated `GET /api/atlas/tools` returned all three read tools; unauthenticated request returned 401.
