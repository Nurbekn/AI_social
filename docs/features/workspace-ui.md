# Workspace UI

## Purpose
Professional and user-friendly AI OS navigation.

## Related files
- src/layouts/Sidebar.tsx
- src/layouts/Header.tsx
- src/layouts/navigation.ts
- src/layouts/layout.css
- src/layouts/DesktopLayout.tsx
- src/app/router.tsx
- src/styles/themes.css
- src/styles/tokens.css
- src/components/ui/BrandIcon.tsx

## Features
- Grouped navigation for Atlas, Channels, Content, Calendar, Inbox, Analytics, AI Team and Settings
- Global page search with Ctrl+K, Escape and backdrop dismissal
- Shared Channels navigation state on Telegram and Instagram pages
- Collapsible desktop sidebar and an overlay drawer on narrow screens
- Atlas conversation history with the first submitted command as the title for new conversations
- CEO workspace profile
- Dark and light themes with browser-persisted preferences

## Requirements
No additional dependencies.

## Status
The frontend builds successfully. Chromium checks covered desktop and 390px views against the running V2 backend.

Atlas is the home route for chat, command results and live workflow progress. Result cards link to the corresponding draft, media project or calendar. The activity and prompt panels load on demand. Settings links to the existing Telegram and Instagram connections, and covers AI accounts, model limits, automation, sources and system controls.


## Loading and render errors

Route pages load as separate lazy chunks while the desktop shell remains visible. A shared loading fallback covers lazy transitions; page-scoped and root error boundaries show recovery UI. API errors expose sanitized backend validation messages and status-based fallbacks. Automatic retries remain disabled for mutation requests.
