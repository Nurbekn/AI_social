# Publishing Integration

## Media preparation

In Studio, attach a completed export to its linked draft. The attachment records the selected render and increments the draft’s publication revision. Content Studio can switch back to the draft image, or explicitly select text-only delivery for Telegram. Use **Validate publication media** to check a draft without contacting a platform, creating a publication attempt or sending content.

Preflight and dispatch validate the draft’s platform, media availability, ordered complete carousel exports, caption length, image dimensions and size, and video codec and size. Source URLs are included in the caption and retained in the draft. The published intent uses the same draft revision and target checks at claim and dispatch. Failed and uncertain attempts retain the draft and media. Studio prevents deletion of a project while a draft references its export.

| Platform | Supported application media |
| --- | --- |
| Telegram Bot API | Explicit text-only posts, PNG/JPEG photos, ordered Studio albums and H.264 MP4 up to 50 MB |
| Instagram via Zernio | Image posts, ordered Studio carousels and vertical 1080×1920 H.264 MP4 video of at least three seconds. The application sets a 200 MB video limit. A connected professional account is required. |
| LinkedIn | Transport unavailable |

Telegram album receipts must account for every item. An uncertain album receipt requires manual verification of the complete album before reconciliation. Zernio media uploads and the final post use the existing publication gates. The same attempt identifier is used for the Zernio idempotency key and external reference. Live publication was excluded from integration verification. [Telegram Bot API](https://core.telegram.org/bots/api) · [Zernio Instagram media requirements](https://docs.zernio.com/platforms/instagram)

## Policy

Copilot is the default. Manual publishing requires an enabled transport, confirmed target and current draft revision. Automatic publication additionally requires Autonomous mode, an enabled schedule and policy, a current policy revision and an unblocked publication window. Emergency stop and quota reservations use the existing transactional policy lock. A timeout after dispatch produces an uncertain attempt with explicit reconciliation rather than an automatic retry.

Content Studio's publication panel reads the target, emergency-stop policy and draft history before showing a media preflight preview. The owner explicitly confirms dispatch. Existing publication history prevents duplicate sends; only a retryable failed attempt at the current draft revision can be retried. `UNCERTAIN` results require platform verification. The draft hold control blocks future automatic dispatch, not an in-flight or completed send. UI build and backend suite passed; live platform publication was not performed.

## Growth analytics

With separate owner opt-ins, the existing Telegram Bot API adapter reads the configured channel's member count and the existing Zernio adapter reads a confirmed Instagram post for the configured professional account. Instagram stores supported values from the matching synced platform record and its source timestamp. Current automated Instagram mappings are views, reach, likes, comments, shares and saves. Unmapped fields remain unavailable or may be imported manually with provenance. Use on-demand Instagram reads. No per-post scheduled polling or analytics webhook has been enabled.

- [Telegram Bot API member counts](https://core.telegram.org/bots/api#getchatmembercount)
- [Zernio post analytics](https://docs.zernio.com/analytics/get-analytics)
