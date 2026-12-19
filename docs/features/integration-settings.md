# Integration Settings

## Backend
- `backend/src/publishing/integration-targets.ts`
- `backend/src/publishing/integration-settings.service.ts`
- `backend/src/publishing/publishing.controller.ts`
- `backend/src/publishing/publishing.module.ts`
- `backend/src/publishing/telegram.service.ts`
- `backend/src/publishing/instagram.service.ts`
- `backend/src/operations/jobs.service.ts`
- `backend/src/intelligence/growth-planning.service.ts`
- `backend/src/atlas-command/owner-actions.service.ts`

## Frontend
- `src/features/system/IntegrationTargetSettings.tsx`
- `src/features/system/IntegrationSettings.tsx`
- `src/features/system/settings.css`

## Database
`IntegrationTarget`

## API
- GET /api/publishing/targets
- PATCH /api/publishing/targets

## Behavior
- Telegram channel and Zernio Instagram account connection cards
- On-demand connection status and Instagram account loading when the settings page opens
- Telegram channel edits and Instagram account selection with backend verification before saving
- Setup only advances after every selected channel reports a verified publishing connection
- Persistent database configuration with environment fallback
- Publishing safety checks

## Security
- API keys remain server-side; secret values are not returned to the browser.
- Automatic publishing must be disabled before changing destinations.
- Policy revision changes invalidate old automatic publishing approvals.

## Pending
- Local functional verification
- Editable encrypted API credentials
- Discussion group reply automation
- LinkedIn integration
