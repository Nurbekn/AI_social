# Community Manager

Growth Lab and Atlas use a brand-scoped queue of owner-redacted feedback. Import a discussion reference, stable comment ID, platform, observed time, and concise summary. An optional publication reference must resolve to a confirmed publication belonging to the same brand and platform. Duplicate imports share the same recorded signal. Corrections, complaints and abuse create deduplicated review notices in Atlas Inbox.

Brand modes are disabled, suggestions, and owner-approved drafts. Disabled is the default. Community Manager uses scoped Brand DNA, retrieved feedback and unchanged associated copy when available. The model runtime treats the feedback as data. Reply proposals and owner approvals remain local with a durable status. External send, moderation and automatic replies are unavailable. Live comment synchronization, private messages and historical discussion retrieval are unavailable. Owners may import redacted feedback and manually act through their authorized platform tools.

Atlas supports `Show community questions [for BRAND]`, `Prepare community reply SIGNAL_ID`, and `Accept feedback opportunity SIGNAL_ID`. The acceptance step records a reviewed Content Bank opportunity and does not publish or contact an audience member.

## Telegram Autonomous Community

### Backend
- `backend/src/community/telegram-community.service.ts`
- `backend/src/community/telegram-community.controller.ts`
- `backend/src/community/community.module.ts`
- `backend/src/publishing/telegram.service.ts`

### Frontend
- `src/features/system/TelegramCommunityPanel.tsx`
- `src/features/system/SettingsCenter.tsx`
- `src/features/system/settings.css`

### Database
- TelegramCommunityConfig
- TelegramCommunityMessage
- OfficeInboxItem

### API
- GET /api/community/telegram
- PATCH /api/community/telegram

### Features
- Automatic Telegram replies with linked discussion filtering and optional private bot messages
- Persistent message queue, recent conversation context and duplicate protection
- Community Manager prompt integration with subscription-first model routing
- Important message escalation, Emergency Stop support and live conversation history

### Limitations
- Text messages only; AI classification is not infallible
- One Telegram polling consumer per bot
- No personal Telegram account access or automatic deletion or moderation
- Retention policy and Virtual Office activity integration pending
- Local verification pending

### Setup owner bot test

Before Setup completes, `ENABLE_TELEGRAM_SETUP_TEST=true` permits polling only when a valid numeric `TELEGRAM_OWNER_CHAT_ID` is configured. The bot answers that owner's private `/start` and `/menu` commands with a fixed setup message. Emergency Stop blocks polling. This path does not invoke an AI model, enable Community Manager, or publish content. After Setup, the existing Community Manager settings and pause checks govern message processing.

During Setup, the verified owner receives a small reply keyboard with connection check and Setup status buttons. Both return the fixed setup response and do not call AI. The full community menu remains governed by the post-Setup Community Manager controls.
