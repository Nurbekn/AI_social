# Content Studio

## Backend
- Persistent content drafts.
- Local PNG storage.
- Workflow integration.
- Duplicate draft prevention.
- Revision-aware text editing.
- Authenticated media retrieval.

## Workspace

Drafts, scheduled publication slots, publication history, carousels and videos have separate views. Telegram and Instagram previews update from the editor and saved image assets. Publication continues to use the existing preflight and confirmation flow. The task progress indicator counts completed backend stages, and render percentages appear when the media worker reports them.

Unsaved text, visual briefs, slide edits and video timelines are stored per draft or project in the current browser. The editor identifies stale revisions and requires the owner to reconcile or discard the local edit. Clearing browser storage removes these local copies.


## Opportunity drafts

Accepted Telegram and Instagram copy enters the same revision-aware editor as rendered drafts. Each text draft records its opportunity, language, platform, copy run, original cited IDs and URLs. The task's unique draft key makes retries idempotent. Accepted draft storage and the task's completion commit together. Owner edits preserve the original attribution.

These drafts start without a designer run or image. Studio skips image loading for text drafts. A Telegram draft with text-only delivery can pass publication preflight. Instagram requires supported media.

## Creative preparation

Open **Visual brief** on a saved draft to prepare, inspect, edit or regenerate it. Prompt-only regeneration is available when the brief matches the current draft and Brand DNA. The editor shows the recent revision history, Designer system prompt revision and source-media references. Edits use an expected revision, and source references stay bound to the same draft.

A draft or Brand DNA edit marks the existing brief stale. A change to the draft, brand or current brief during preparation blocks a stale write. The existing media renderer remains available through its current controls.


## Image assets

Open **Image assets** to inspect the active image history, upload a replacement, import selected source media with usage rights, render a local graphic, or request generation through an eligible adapter. Edit generation prompts in **Visual brief**. The panel shows the provider blocker when generation is unavailable and keeps the active preview on failures. See [Creative Engine](creative-engine.md).

Saved drafts can supply evidence and ready image assets to [Carousel Studio](creative-studio.md#carousel-studio) and [Video Studio](video-editor.md). Content Bank displays the same authenticated draft records and project revisions alongside reviewed Market Intelligence opportunities. Attach a completed export to its linked draft before running publication preflight.

## Owner post production

The Posts workspace starts a PostgreSQL content-production workflow from a Brand DNA profile, platform, language, topic and media selection. Atlas draft commands and scheduled opportunity production share the editorial strategy and copy stages. The device stores the form, request ID and workflow ID so a reload can resume progress polling. Repeating the same request ID returns the existing workflow.

An explicit Telegram text draft is eligible for manual text delivery. Instagram requires supported media at preflight. Image mode renders a local graphic after the text is saved. Automatic mode uses Content Strategist’s media recommendation. Instagram requires a visual format. Carousel and video choices open the existing project editors with the draft selected. Video projects start from a rendered draft image and still need Studio export. Text, image assets and visual prompts have separate editor controls. Owner-created drafts start on automatic publication hold.
