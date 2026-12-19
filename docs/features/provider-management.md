# Provider Account Management

## Requirements
- Native in-app account connection.
- Official OAuth integrations.
- Add, switch and disconnect accounts.
- Per-account provider configuration.
- Dynamic model discovery.
- Encrypted local credential storage.
- Configurable quota reserve.
- No automatic paid fallback.
- No credential sharing between users.
- No automatic account rotation to bypass limits.
- Public distribution eligibility review.

## UX
- Settings > AI Providers.
- Smart Onboarding integration.
- Connection status.
- Manage usage.
- Reconnect and disconnect.
- No terminal required in the final application.

## Implementation sequence
1. Provider Account Management backend.
2. Settings with native Connect controls.
3. Account switching and secure session management.
4. Atlas Conversation Engine.
5. Gemini and Antigravity integrations.

## Current backend
- Authenticated GPT status, profiles, models, connect, add, select, disconnect and usage confirmation endpoints.
- Session responses include selected status, profile label and identity fields, with no OAuth credentials.
- Inference requires an explicit usage confirmation for the active profile. The confirmation is cleared by connect, select and disconnect, and after a backend restart.
- Account management and inference share an exclusive lock. A switch during inference returns 409; there is no automatic account rotation.
- Local API check passed: one connected profile, nine models, `usageConfirmed: false`, unauthenticated request 401 and invalid profile ID 400.
- Backend build, lint and 21 unit tests passed, including lock and confirmation tests.

## Remaining application work
- Connect the Settings interface after a secure browser session is available; the frontend has no owner-token session yet.
- Persist per-account provider preferences and quota settings.
- Verify OAuth connect, profile selection and disconnect through the application UI.

## Frontend integration

- Shared authenticated API client.
- Vite local development proxy.
- Connect and add accounts.
- Account selection and disconnection.
- Dynamic model discovery.
- Owner usage confirmation.
- In-memory development authentication.

AI provider settings are grouped into account connections, model selection, and agent model assignment. The ChatGPT card shows connection readiness, active profiles, available models, usage confirmation and paid-fallback status. Gemini is shown separately; Antigravity inspection is available in a collapsed section. Existing routing and per-agent model selection behavior is unchanged.

## Pending

## Google Providers

- Official Gemini model discovery.
- Optional free-tier Gemini API.
- Antigravity official CLI integration.
- Google account authentication.
- Model and quota discovery.
- Separate technical agent runtime.
- No unauthorized OAuth token extraction.
- No automatic paid fallback.

## Google provider pending

- Gemini funding verification and inference.
- Antigravity quota schema validation.
- Account-specific quota reservation.
- Technical agent sandbox testing.
- Native account management UI.

## Pending

- Native desktop authentication bridge.
- Automatic credential storage setup.
- Persistent account-specific preferences.
- Runtime response validation.
- Production desktop packaging.
- Local integration tests.

## Image provider eligibility

Image generation uses a dedicated adapter registry. It prefers GPT Image among qualifying adapters. Registration requires verified subscription or free entitlement, a provider-enforced guarantee against paid overage, an observable reserve and a local hourly limit. The existing Quota Guardian reserves capacity on image-specific keys. A provider error or exhausted budget leaves the request blocked or failed without automatic fallback.

Production registers no image transport. The current Sign in with ChatGPT preview lists image generation as unsupported, and API billing is separate from ChatGPT plan billing. Text-provider confirmation and API keys do not unlock generation. Studio remains available for uploads, approved source imports and local graphics. [Sign in with ChatGPT preview limits](https://developers.openai.com/siwc/token-sharing-open-source/preview-limitations) · [OpenAI billing separation](https://help.openai.com/en/articles/9039756-managing-billing-for-chatgpt-and-the-api-platform)

## Studio media eligibility

There are no enabled production GPT Image, AI video or cloud transcription adapters. ElevenLabs remains unavailable in Studio. The preliminary backend audio service does not establish verified funding, disable paid overage or implement the required persistent monthly allowance. Maintain the existing provider restrictions until each condition can be verified. Local PNG, FFmpeg export, owner-supplied MP3 and optional whisper.cpp do not use provider credits. Editorial planning and translation continue through the guarded subscription and verified-free router.

## Task 05.8 operational status

The actual V2 backend returned a connected ChatGPT profile with plan sharing enabled and nine discovered models. Per-startup usage confirmation was false. The owner should open ChatGPT usage settings, disable use of additional credits, set the app usage limit to protect the 50% reserve, then open Settings → AI Providers and select **Confirm usage settings**. The active OAuth profile is stored by the local encrypted SDK. Session consent in AI OS remains transient by design. Current GPT capacity is not observable through this adapter. The application records requests and cooldowns in PostgreSQL and skips quota reservation while the GPT profile is unavailable or unconfirmed. [ChatGPT app usage controls](https://help.openai.com/en/articles/20001542-using-your-chatgpt-plan-in-other-apps-and-sites)

Gemini reported no configured key. To test it live, configure a Google AI Studio project with billing disabled, verify the intended text model is included in its free tier, and record the exact key fingerprint and model through the existing environment settings. Antigravity was installed and remains excluded from inference. Live AI generation and paid fallback were excluded from Task 05.8.

Antigravity 1.5.30 reported a connected account, model discovery and approximately 99.4% remaining on its weekly Gemini bucket during this check. Its execution gate remained disabled. Model discovery and a quota reading do not establish an executable or no-cost application integration.

## Desktop release

The desktop reuses the existing connected-account UI and the supported local ChatGPT client when its SDK and Linux Secret Service key are installed. Model discovery, connection and owner usage confirmation remain distinct from inference eligibility. Where remote remaining quota is unavailable, local caps cannot guarantee an exact 50% reserve. Gemini requires the verified key/model pair and explicit billing-free eligibility. Google AI plans and signed-in ChatGPT entitlements are independent of API billing. Antigravity inspection remains available with execution disabled. See [OpenAI account and API credit terms](https://help.openai.com/en/articles/20001626-api-credits-benefit-for-eligible-chatgpt-subscriptions).

[Configuration inventory and workstation audit](../CONFIGURATION.md#integration-readiness) records the supported environment variables and remaining configuration gaps.
