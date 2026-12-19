# Agent Builder

## Purpose

Create custom agent configurations without modifying source code.

## Frontend

- Custom agent name and description.
- Department selection.
- Responsibilities entered as separate lines.
- Unique agent IDs.
- Persistent local agent catalog.
- Dynamic profiles and prompt editor for custom agents.

## Rules

- Custom agents have no implicit tool permissions.
- Creating an agent does not start its execution.
- Atlas remains the central director.
- Custom agent definitions are frontend configuration, not a security boundary.

## Pending

- Agent editing and deletion.
- Skills and tools configuration.
- Personality management.
- Backend persistence.
- Runtime permissions and validation.

## Verification

- `npm run build`: passed.
- `npm run lint`: passed.
- Agent store runtime checks passed for custom agent creation and persistence.
- Browser UI checks remain pending.
