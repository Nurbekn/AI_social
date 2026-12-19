# Local Owner Access

## Purpose

Allow the owner to access AI OS locally without
manually entering an API token.

## Configuration

AIOS_LOCAL_OWNER=true

## Related files

- backend/src/auth/auth.guard.ts
- backend/src/main.ts
- backend/src/web-http.ts
- src/services/apiClient.ts
- src/features/providers/ProvidersPanel.tsx

## Behavior

- Automatic local owner access
- No Unlock or Lock session buttons
- Automatic provider status loading
- No owner token exposed to frontend

## Security

- Loopback access only (127.0.0.1)
- Same-origin requests
- Backend authentication retained
- Not intended for public deployment

## Known limitations

- Legacy desktop backup requires migration.
- Provider inference requires a separate test.

## Status

- Settings UI: verified
- Full security testing: pending
