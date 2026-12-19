# Atlas Conversation Engine

## Features
- Real model inference.
- Persistent conversation turns.
- Bounded recent context.
- Request deduplication.
- Provider and model metadata.
- Explicit failure and deferred states.

## Policies
- Hybrid Autonomy.
- Smart Execution.
- Subscription-first.
- 50% quota reserve target.
- No fabricated execution results.

## Task 03 workspace

Owner commands and conversational inference share the same conversation history. Typed execution receipts carry actual operation results, proposal and approval IDs, or references to persisted workflows. The UI loads current workflow tasks and approval state from the backend. See [Atlas Command Engine](atlas-command-engine.md) for the supported actions and execution model.

## Frontend integration

- Shared in-memory authentication.
- Real Atlas API requests.
- Persistent conversation history.
- Existing draft and model selection.
- Provider metadata.
- No fabricated responses.

Atlas's home page includes a hideable Getting Started checklist with model, channel, brand and operating-mode links. Its first-content action creates a new conversation and prefills an editable prompt without submitting it. Live Dashboard and Prompt Studio are opt-in disclosures so dashboard polling does not run while hidden.

## Pending

- Streaming and cancellation.
- Markdown rendering.
- Server-side conversation listing.
- Native desktop authentication.
- Cross-account context consent.
