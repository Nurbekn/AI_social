# Creative Engine

## Visual briefs

Designer prepares a structured brief from a saved draft, its Brand DNA, and available cited evidence. The durable workflow uses the current Designer system prompt and the existing provider eligibility and quota rules. Atlas reviews the output before saving and can request one revision.

The brief records concept, objective, composition, hierarchy, palette, typography, aspect ratio, branding, watermark placement, alt text, readability and an image-generation prompt. Telegram uses 1:1 and Instagram uses 4:5. For other drafts, the saved portrait format selects 4:5 and the default is 1:1.

Original graphics use an empty media selection. Designer can select media only from recorded references on the draft's cited sources. For opportunity drafts, the evidence excerpts come from the original Market Intelligence snapshot. Media URLs come from stored source metadata when preparation is queued. Owners must confirm usage rights before importing a referenced raster. Drafts with only a brand label require a unique matching Brand DNA profile.

Prompt-only regeneration uses the current brief and updates only the image prompt. Full regeneration passes prior visual direction when available. Long copy enters the model as a bounded excerpt. Brief status and preparation state appear in Atlas and [Content Studio](content-studio.md).

## Local graphic renderer

The existing validated SVG-to-PNG renderer remains available for square and portrait graphics. It keeps its existing theme catalog, escaping, authenticated endpoints and image-bearing draft workflow. The draft image workflow can also attach a local graphic directly. It labels the result **Local graphic** and records no inference provider.

## Draft image assets

Content Studio can create an image from the current visual brief when a runtime adapter qualifies. Owners can edit the prompt in the Visual Brief panel, regenerate, upload a PNG/JPEG/WebP replacement, or import a recorded source image. Source import accepts public HTTPS raster responses with verified TLS, pinned public DNS and no redirects. It requires an explicit usage-rights confirmation. The app records selected source URLs and skips external media when preparing a generated-image prompt.

The image pipeline center-crops to 1080 × 1080 for Telegram and 1080 × 1350 for Instagram and portrait drafts. It encodes a local PNG and can add owner-supplied watermark text in any corner. Brand and composition directions from the visual brief enter the generation prompt. The local renderer includes the draft's brand label.

Cloudflare Workers AI uses Flux Schnell with `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN`. The token needs Workers AI inference access and Billing Read for the same account. The account subscriptions endpoint must confirm a zero-priced Workers Free subscription before the app sends a prompt. The app reserves up to 20 attempts per rolling hour and relies on Cloudflare to enforce the daily Free limit. `CLOUDFLARE_IMAGE_STEPS` accepts 6 or defaults to 4. If Cloudflare is unavailable, the plan cannot be verified, a limit is reached, or a current visual brief is missing, a generated-image request can attach a local graphic and records that origin. The Emergency Stop and revision safeguards still apply. [Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/)

An asset records its origin, draft and visual brief revisions, provider and model when applicable, effective generation prompt, dimensions, watermark and result. Each successful request makes one asset active. Content Studio shows the latest 30 image records and previews successful revisions. A failed, blocked or interrupted request keeps the current image. Historical asset restoration, cropping controls, automatic rights verification, and asset retention controls remain pending.

## Carousel and video artifacts

The validated local renderer now also handles draft-linked carousel project revisions. Slide content and theme are editable. Owners can render selected slides, restore a revision and export complete ordered collections. Video exports use the same workflow and artifact history. See [Studio editing and export](creative-studio.md), [video processing](video-editor.md) and [transcription and audio](advanced-media.md).
