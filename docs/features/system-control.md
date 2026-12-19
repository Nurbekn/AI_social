# System Control

## Purpose

Monitor and control AI OS through Atlas.

## Frontend

- AutomationPage: engine monitoring.
- SettingsPage: provider and policy monitoring.
- SystemPage: shared system interface.
- systemApi.ts: validated read-only status API.

## Business rules

- Atlas is the primary management interface.
- Never expose credentials to frontend state.
- Never fabricate provider quotas.
- No additional paid usage without authorization.
- Preserve owner access to AI subscriptions.
- Use deterministic logic before AI calls.
- Retrieve relevant memory only.
- Require approval for software code changes.
- Never expand permissions autonomously.
- Emergency Stop must not depend on AI.
- Unknown authorization must fail closed.

## Pending

- Provider authentication.
- Model Router.
- Secure credential storage.
- Memory retrieval engine.
- Automation scheduler.
- Permission enforcement.
- Emergency Stop backend.
- Crash recovery and missed task handling.
- Audit logs and rollback.

## Verification

Local build, lint and browser tests pending.
