# Global Search

## Purpose
Provide fast access to application pages without requiring users to navigate through multiple menus.

## Current scope
- Search centralized navigation using page descriptions and keyword aliases.
- Ctrl/Cmd + K shortcut and clickable search trigger.
- Arrow key selection, Enter navigation and Escape close behavior.
- Accessible native dialog with dark and light theme support.

## Architecture
- `src/layouts/navigation.ts`: searchable navigation data.
- `src/lib/searchNavigation.ts`: pure search logic.
- `src/hooks/useKeyboardShortcut.ts`: reusable keyboard shortcuts.
- `src/components/common/SearchDialog.tsx`: search interface.

## Future scope
- Search agents, posts, media, scheduled tasks and settings.
- Execute quick actions and context-aware Atlas commands.

## Constraints
- Navigation search makes no AI calls.
- Do not show fabricated search results.
- Reuse the centralized navigation configuration.

## Verification
- `npm run build`: passed.
- `npm run lint`: passed.
- Interactive browser checks for Ctrl/Cmd + K, query matching and keyboard selection remain pending; the existing Vite dev server could not be reached from this environment.
