# Instagram Community Manager

## Backend
- `backend/src/community/instagram-community.service.ts`
- `backend/src/community/instagram-community.controller.ts`
- `backend/src/community/community.module.ts`
- `backend/src/publishing/instagram.service.ts`

## Frontend
- `src/features/system/InstagramCommunityPanel.tsx`
- `src/features/system/SettingsCenter.tsx`

## API
- GET /api/community/instagram
- PATCH /api/community/instagram
- POST /api/community/instagram/check

## Features
- Automatic public comment replies
- Brand and agent prompt context
- Persistent queue and duplicate reply protection
- Important message escalation and Emergency Stop
- Subscription-first model routing

## Limitations
- Five recent posts per cycle and first page of comments only
- Ten-minute polling, not real-time
- Thirty send attempts per rolling 24 hours
- DM sending disabled; webhook ingestion pending
- Live reply and browser verification pending
- TechTunez Brand Profile is absent from the current V2 database, so the worker remains disabled.
- Only posts explicitly marked FEED or REELS in the inbox listing are eligible.

## Webhook delivery

Instagram comments enter the persistent queue through the signed Zernio `comment.received` webhook on loopback port 3001. The receiver requires `ZERNIO_WEBHOOK_SECRET` (at least 32 characters), verifies raw-body HMAC, and stores accepted events before acknowledging. A 60-second local queue check retries delayed work without scanning Instagram. Public HTTPS tunnel configuration remains a deployment requirement.

## Webhook delivery

Instagram comments enter the persistent queue through signed Zernio `comment.received` events at the loopback receiver on port 3001. Raw-body HMAC verification happens before event processing. The local 60-second worker only checks queued webhook events and does not scan Instagram. A public HTTPS tunnel and secret configuration remain deployment prerequisites.
