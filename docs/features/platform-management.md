# Platform Management

## Purpose
Manage Telegram and Instagram from the Channels workspace, with Atlas available for assisted operations.

## Frontend
- Channels page: reads configured target IDs, credential presence, publishing policy and brand list without polling or making AI requests.
- Shared PlatformPage: status overview, connection setup, comment tools, Telegram Bot Builder and Instagram inbox.
- Platform-specific configuration.
- Integration status.
- Operation mode.
- Brand DNA inspection.
- Atlas command handoff.
- The Channels navigation item remains active on the legacy Telegram and Instagram routes. Platform pages link back to Channels.
- A configured target and credential are not presented as a verified live connection; use the platform status check for that.

## Business rules
- Each platform has independent settings.
- Autonomous mode permits authorized automation.
- Copilot mode never publishes automatically.
- Unknown mode must block publishing.
- Credentials must never be exposed to frontend state.
- Mode changes must be enforced on the backend.
- Atlas is the primary management interface.
- V1 remains untouched.

## Desktop release

The Telegram status check reads the bot identity, channel administrator posting permission and linked discussion group when Telegram returns one. Connecting credentials does not enable the publishing policy. Telegram and Instagram configuration still uses the private backend environment. To disconnect in this release, exit the desktop, disable the corresponding publishing flag and remove its credential and target, then restart. Revoke the credential at the platform if it should no longer be usable.

Instagram uses the existing Zernio configured professional account. Verify account capabilities and the applicable subscription or analytics costs before enabling it. LinkedIn delivery remains unavailable. [Telegram Bot API permissions](https://core.telegram.org/bots/api).

## Growth and community capabilities

Publication and analytics have independent owner opt-ins. The authenticated Growth Lab supports a verified manual import for either platform, an optional Telegram channel member count and an optional Instagram post snapshot through the configured Zernio professional account. The existing connection checks and publication policy continue to govern posting. See [analytics setup](publishing-integration.md#growth-analytics).

Community feedback supports owner-redacted imports and opt-in, summarized public community signals after successful Community Manager replies. Private messages are excluded from Audience Intelligence. Instagram webhook delivery still requires a public HTTPS route to the isolated receiver; no such tunnel is configured. See [Community Manager](community-manager.md) and [Audience Intelligence](audience-intelligence.md).

The Channels page and navigation passed `npm run build`. Browser interaction and live platform status checks were not run.

[Configuration inventory and V1 reuse audit](../CONFIGURATION.md#reusing-v1-credentials) records the supported environment variables and remaining configuration gaps.
