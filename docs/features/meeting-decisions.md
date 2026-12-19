# Meeting Decisions

## Purpose
Convert CEO meeting decisions into persistent agent workflows.

## Backend
- backend/src/meetings/meetings.service.ts
- backend/src/meetings/meetings.controller.ts
- backend/src/meetings/meetings.module.ts
- backend/src/orchestration/workflow.service.ts

## Frontend
- src/services/meetingApi.ts
- src/features/agents/MeetingDecisions.tsx
- src/features/agents/MeetingRoom.tsx
- src/features/agents/meeting-room.css
- src/features/atlas/AtlasExecutionCard.tsx

## API
GET /api/meetings/:id/decisions
POST /api/meetings/:id/decisions

## Database
- WorkflowPlan
- WorkflowTask
- WorkflowEvent

## Behavior
- Persistent decisions
- Duplicate request protection
- Explicit owner approval
- Existing workflow execution and review
- Task status and results

## Requirements
Scheduler must be enabled for execution.

## Limitations
- Decisions are entered manually by the CEO.
- No automatic publication from decisions.
- Local functional verification pending.
