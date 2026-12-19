# Telegram Bot Builder

## Backend
- `backend/src/community/bot-menu.service.ts`
- `backend/src/community/bot-menu.controller.ts`
- `backend/src/community/community.module.ts`
- `backend/src/community/telegram-community.service.ts`
- `backend/src/publishing/telegram.service.ts`

## Frontend
- `src/features/system/TelegramBotBuilder.tsx`
- `src/features/system/SettingsCenter.tsx`
- `src/features/system/settings.css`

## API
- GET /api/community/telegram/bot
- PATCH /api/community/telegram/bot
- POST /api/community/telegram/bot/commands

## Database
TelegramCommunityConfig

## Features
- Editable welcome message; add, remove, rename and reorder buttons
- Telegram command registration and live menu preview
- Published Telegram post links, AI conversation and CEO escalation
- Public resource configuration

## Requirements
- Telegram Community enabled
- Private bot messages enabled
- Valid Telegram bot token

## Limitations
- Supported button actions are predefined.
- Trends and resources are configured manually.
- Multilingual menu is pending.
- Escalated submissions do not yet receive automatic acknowledgement.
- Local functional verification is pending.

Telegram Community Manager now uses long polling with a 25-second Telegram wait and acknowledges updates on the next request using its in-memory update offset. It only runs AI processing when new or pending messages exist.

Telegram Community Manager uses long polling with a 25-second Telegram wait and acknowledges received updates by supplying the next offset. AI is invoked only for received or pending queued messages.
