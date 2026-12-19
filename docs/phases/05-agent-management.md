# Agent Management Engine

## Purpose
Provide shared backend tools for Atlas and manual agent management.

## Implemented design
- Agent creation and retrieval.
- Prompt updates, history, and restoration.
- Transactional updates and optimistic concurrency control.

## Business rules
- Preserve previous prompt versions.
- Restore prompts as new revisions.
- Reject conflicting updates.
- Protect HTTP endpoints with authentication.
- Reuse AgentsService across interfaces.
- Prompts cannot override tool permissions.

## Pending
- Built-in agent initialization.
- Frontend data migration.
- Agent model and status management.
- Atlas tool registration.
- Tool-level authorization.
- Full audit logging.
- Automated tests.

## Verification
Verified locally on 2026-12-16:
- Prisma migration applied and Client generated.
- Backend build and ESLint passed.
- Agent creation, retrieval, prompt update, history, and restoration passed.
- Restoring revision 1 created revision 3 while preserving revisions 1 and 2.
- Stale revision returned 409; unauthenticated request returned 401.
