# Live Dashboard

## Purpose
Display actual AI office activity on the Atlas home page.

## Files
- src/features/atlas/LiveDashboard.tsx
- src/features/atlas/AtlasPage.tsx
- src/features/atlas/atlas.css
- src/services/officeApi.ts

## Backend
- backend/src/atlas-command/office.service.ts

## API
GET /api/atlas/office

## Behavior
- Refreshes every 10 seconds only while the tab is visible.
- Displays agent activity and draft counts.
- Displays provider and scheduler states.
- Links to agent profiles and Virtual Office.
- Shows errors instead of simulated activity.

## Status
Local build passed. Browser test pending.
## Real Agent Activity

- ModelRouter tracks in-flight agent requests.
- Community and meeting activity appears in the office.
- Agent cards use database identifiers.
- Shared visibility-aware dashboard refresh.
- Hidden browser tabs stop dashboard polling.
- Enter submits Atlas messages.
- Existing provider and quota rules remain unchanged.

Limitations:
- Dashboard refresh interval is 10 seconds.
- Short requests may finish between refreshes.
- Activity counters are process-local.
- Local functional verification pending.
