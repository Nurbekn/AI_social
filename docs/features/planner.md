# Smart Planner

## Purpose

Inspect scheduled work and task states reported by the backend. Atlas remains the primary way to request planning and task changes.

## Architecture

- `PlannerPage.tsx` shows a weekly calendar and read-only task list.
- `planner.types.ts` defines task status, platform and payload types.
- `plannerApi.ts` requests tasks from the configured Atlas API origin.
- Planner state is fetched for the selected day and is not duplicated in a persistent client store.

## API contract

- `GET {VITE_ATLAS_API_URL}/planner/tasks?date=YYYY-MM-DD&timezone=Asia%2FTashkent`
- The response must be an array of validated planner task objects.
- Requests are aborted when the selected date changes or the page unmounts.
- The endpoint is read-only. The frontend does not create or mark tasks complete.

## Business rules

- Calendar calculations and chronological sorting are deterministic frontend logic.
- Task status is supplied by the backend.
- Times are displayed in `Asia/Tashkent`.
- No fabricated task data or execution results.
- The Atlas action opens a new conversation with a date-specific planning prompt.
- The page shows counts for total, scheduled and completed tasks from the selected day's backend response.
- When the local scheduler is disabled, the page links to Automation settings. Empty days offer a first-task action that opens Atlas with a prompt and does not publish automatically.

## Pending

- Authenticated task API and durable task records.
- Live status updates.
- Task changes and cancellation through authorized Atlas tools.
- Approval, execution and verification lifecycle.

## Verification

Build and lint results are recorded in `docs/PROGRESS.md`. UI and configured API behavior require a backend environment for full verification.

Calendar can filter Telegram, Instagram and internal work. Channel-specific content workflows and V2 publication slots carry their recorded platform. The calendar also projects future slots from the current Setup channel's configured clock times and shows when execution is paused. Same-brand independent recurring Telegram and Instagram publishing configurations still require a dedicated settings and policy model.
