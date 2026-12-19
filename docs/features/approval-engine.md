# Approval Engine & Audit Log

## Product decisions
- Hybrid Autonomy.
- Smart Execution.
- Owner approval for high-risk actions.

## Initial implementation
- Prompt-change proposals.
- Owner approve and reject endpoints.
- 24-hour approval lifetime.
- Single-use approvals.
- Optimistic concurrency control.
- Transactional execution and audit records.

## Security
- Owner authentication required.
- No secrets in audit records.
- No AI-controlled approval decisions.
- Expired approvals cannot execute.

## Task 03 approvals

Atlas can stage prompt changes and rollbacks against the current prompt revision. Approval archives the active version and activates the replacement transactionally. Rollback preserves the archived text. Publication-policy changes and lifting an emergency stop also use the Approval Engine. These approvals expire after 15 minutes and recheck policy revision and immutable publication gates during execution. Atlas conversation cards load the current approval state and let the authenticated owner approve or reject it.

## Verification
- The initial phase applied its three migrations. Task 03 verification is recorded in [Progress](../PROGRESS.md).
- Backend build, ESLint, and all 12 unit tests passed.
- Local API check passed all nine approval scenarios: proposal creation; unchanged prompt before approval; updated prompt after approval; preserved prompt history; repeat approval conflict; rejected proposal not executed; stale revision blocked; audit entries created; unauthenticated request rejected.
