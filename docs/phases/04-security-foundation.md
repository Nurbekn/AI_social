# Security Foundation

## Authentication
- Single-owner local authentication.
- Random 256-bit bearer token.
- Global authentication guard.
- Explicit public health endpoint.
- Fail-closed configuration.
- Loopback-only backend.

## Rules
- Never commit secrets.
- Never expose owner tokens to AI agents.
- Authentication does not grant tool permissions.
- Authorization must be enforced on the backend.
- No autonomous permission escalation.
- No unauthorized paid usage.
- Preserve V1.

## Pending
- Frontend session management.
- Tool permission registry.
- Approval lifecycle.
- Audit logging.
- Rate limiting.
- Token rotation workflow.
- Multi-user authentication for public release.

## Verification
Local tests pending.
