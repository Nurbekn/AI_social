# Settings Center

## Frontend
- `src/features/system/SettingsCenter.tsx`
- `src/features/system/IntegrationSettings.tsx`
- `src/features/system/AutomationSettings.tsx`
- `src/features/system/settings.css`
- `src/features/system/SystemPage.tsx`

## Existing modules
- ProvidersPanel
- WebStatusPanel
- EmergencyStop
- useThemeStore

## Backend APIs
- GET /api/publishing/policy
- PATCH /api/publishing/policy
- GET /api/publishing/capabilities
- GET /api/publishing/telegram/status
- GET /api/publishing/instagram/status

## Features
- Categorized settings with URL selection
- Colorful navigation icons
- Five categories: General, AI Configuration, Connections, Automation, System
- Theme selection remains in the app header
- Integration status with links to platform Connection tabs
- Legacy Settings links redirect to Telegram, Instagram, or Agents pages
- Telegram Community and Bot Builder, and Instagram Community and Inbox live on their platform pages
- Copilot and Autonomous modes
- Daily publishing limit
- Emergency stop

## Pending
- Editable integration credentials
- Telegram channel and group configuration
- Telegram automatic replies
- Instagram Zernio configuration
- LinkedIn integration
- Web backup management
- Local functional verification


## Research and recurring posts

Settings → Research adds competitor and local-news RSS, web page or GitHub Release sources. Validate a source before enabling it. Metadata edits and enable/disable use the same registry as scheduled research, including its public-fetch restrictions and cached evidence.

Setup and Settings → Automation support separate owner-local daily times for Telegram and Instagram. Leave a channel blank to pause its schedule. Existing workspaces initially retain their legacy primary schedule. Each scheduled slot has a platform-specific target and deduplication key. Daily publication limits, reviewed content, account permissions and emergency stop also apply to recurring slots.
