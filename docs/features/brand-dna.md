# Brand DNA

## Purpose
Provide shared brand context to all agents.

## Context
- Brand identity.
- Niche and audience.
- Language and tone.
- Content pillars.
- Visual guidelines.
- Differentiation.
- Editorial boundaries.

## Business rules
- Atlas manages brand configuration.
- Agents reuse shared brand context.
- Brand-specific settings remain isolated.
- Setup captures goals and editorial preferences in the existing `BrandProfile.rules` field.
- Setup previews the brand context locally without an AI request.
- Brand changes preserve version history.
- Brand instructions cannot override permissions.

## Setup editor
- Topic, audience and tone choices are searchable and expandable; custom values are stored in their existing Brand DNA fields.
- Brand goals and editorial preferences are line-based values in the existing rules field. No schema migration is required.
- TechTunez receives recommended goals when its rules field is empty; existing non-empty brand rules are preserved.
- In-progress Setup values are autosaved in browser localStorage and restored after reload; the draft is cleared after a successful Start. AI Configuration remembers the last active tab locally.

## Pending
- Backend persistence and versioning.
- Atlas onboarding tools.
- Agent context injection.
- Multi-brand isolation.
- Rollback support.

## Verification
`npm run build` passed for Setup and AI Configuration persistence. Browser reload behavior was not manually exercised.

The Setup schedule step provides daily post counts, time presets, a 24-hour timeline, and an Atlas plan preview. Research frequency, operating mode, media preferences, and owner alerts are saved with the local draft.

The Setup Launch Center summarizes the draft and displays backend readiness checks with links to the relevant setup steps. Start stays disabled until validation reports ready. The scheduler can be enabled locally without enabling autonomous publication.

Launch Center automatically checks readiness on entry and when pending task consent changes. Channel checks distinguish disabled publishing from connection failures.
