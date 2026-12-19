# Permission Engine

## Confirmed product decisions
- Hybrid Autonomy.
- Smart Execution.
- Atlas-first interaction.

## Principles
- Default deny.
- Backend-enforced permissions.
- Clear and permitted owner commands execute directly.
- Clarify ambiguous commands.
- Require approval for high-risk actions.
- No autonomous permission escalation.
- No unauthorized paid usage.

## Initial policy
- agents.list: allow
- agents.get: allow
- agents.getPrompt: allow
- Unregistered tools: deny

## Approval and audit flow
- Owner can propose an agent prompt change for approval.
- An approval expires after 24 hours and can be approved or rejected once.
- Approval execution updates the prompt, archives the previous revision, and records audit metadata in one transaction.
- Audit details contain revision metadata, not prompt text or credentials.

## Pending
- Context-aware authorization.
- Autonomous improvement limits.
- Write-tool permissions.

## Local verification
- Prisma migration, Client generation, backend build, 12 unit tests, and lint passed on 2026-12-16.
- Local API check confirmed approve, reject, archived prompt, replay conflict (409), audit events, and unauthenticated denial (401).

## Agent runtime tool scope

The existing Tool Registry and permission policy remain the execution boundary. Agent model requests use a narrower scope than owner-side tooling. They may read their own configuration metadata only. Directory access, prompt reads, write operations and publication stay outside this tool loop. The runtime records successful, denied, invalid and failed tool requests. Copilot, Autonomous, emergency-stop and publishing approval controls retain their existing services.
