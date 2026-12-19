# Creative Studio

Creative Studio uses the existing Content Studio draft, visual brief and image asset APIs. Its carousel projects and the [Video Studio](video-editor.md) share a PostgreSQL project and revision format, Content Bank and the Atlas scheduler. Brand profiles, draft citations and active agent prompts are resolved through the existing services.

## Media selection and Image Studio

Content Strategist selects the media type during an automatic editorial plan. Telegram supports text-only drafts. Instagram accepts media through publication preflight. Reviewed research opportunities can recommend text, a rights-reviewed source image, an original graphic, an AI image, a carousel or video. The recommendation is stored with the saved copy. Source imports require a recorded reference and explicit usage-rights confirmation.

Image Studio supports visual-brief and prompt revisions, prompt regeneration, owner uploads, source images and local Brand DNA graphics. Original graphics derive their theme from the brand’s tone and topics. The production image adapter registry is empty because this installation has no verified entitlement without paid overage. Copy stays in Content when an image is unavailable. [OpenAI image pricing](https://developers.openai.com/api/docs/pricing) · [Gemini image pricing](https://ai.google.dev/gemini-api/docs/pricing#gemini-3.1-flash-image)

## Carousel Studio

Create a carousel from an existing draft or a project title and queue the slide plan in that form. Atlas accepts commands such as `Instagram uchun carousel tayyorla: Git commit yozish` and `Qoralamadan carousel tayyorla <draft-id>`. Atlas queues Content Strategist, Copywriter and Creative Designer in sequence and reviews each structured handoff. Accepted plans can be loaded into the editor while their base revision remains current. Owners can also author slides directly. Every slide has bounded text, a position and a structured layout.

The local Sharp renderer exports two to six PNGs at 1080×1080 or 1080×1350. Layouts include editorial text, labeled diagrams, comparisons, draft imagery and source-linked bar charts. Finishing includes high-contrast themes, brand text, slide numbers and bounded title/body wrapping. The app validates asset presence, ordering, evidence references for charts and overflow before export. Image inference is optional.

Edit, insert, reorder or remove slides, choose a different theme or layout, select a ready image from the linked draft, and save a revision. Choose an individual slide for regeneration or render a complete revision. Single-slide exports leave other saved slides and prior renders intact. Use history to restore a specification and download individual PNGs or a TAR containing the complete ordered render.

## Workflow and publication

The workflow queue records attempts, approvals where required by the workflow engine, progress, editorial run results and validated artifact references. Design and narration plans are suggestions until an owner saves them into a project. Successful exports are local artifacts. Keep the existing publisher and its approval, hold, emergency stop and channel checks as the only publication path. A completed export can be attached to its linked draft. The publisher validates the format and attachment count during preflight and still applies the usual approval and duplicate-delivery checks.

Content has separate Postlar, Nashrlar, Carousel, Video and G‘oyalar views. Only the selected view mounts its data components. Draft editors open on demand inside a row; collapsing an already opened editor keeps it mounted so unsaved text remains while navigating within the page. Post creation is collapsed by default. Publication history reads the existing publishing history endpoint and reports the stored status without inferring success from an unsent draft.
