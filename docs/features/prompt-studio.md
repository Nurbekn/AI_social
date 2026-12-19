# Prompt Studio

## Purpose

Edit per-agent behavior prompts without changing source code.

## Frontend

- Editable per-agent system prompt generated from the role catalog by default.
- Explicit save and cancel controls.
- Reset to the generated default prompt.
- Prompt history with up to 20 saved prior versions and restore-to-editor behavior.
- Independent Auto, GPT and Gemini preferences per agent.
- Atlas configuration support.
- Test Playground placeholder remains disabled until a safe backend sandbox exists.

## Storage

- Zustand persist stores custom agents and their configurations locally.
- Prompt history is capped at 20 versions per agent.
- Editable prompts are capped at 12,000 characters.

## Rules

- Unsaved edits remain in component state and do not change the saved configuration.
- Restoring a version loads it into the editor; the user must explicitly save it.
- Returning to the generated default stores `null` as the custom prompt.
- Model selection records a preference only; providers are not connected.
- Prompts cannot grant tool permissions; the backend must enforce permissions.
- Saved changes are intended for subsequent agent runs once a runtime exists.

## Pending

- Secure database storage.
- Prompt testing sandbox and AI-assisted optimization.
- Runtime context assembly for brand, memory and tasks.
- Unsaved changes navigation warning.

## Verification

- `npm run build`: passed.
- `npm run lint`: passed.
- Agent store runtime checks passed for independent configs, prompt history, default reset, history limit and persisted data.
- Browser UI checks remain pending.
