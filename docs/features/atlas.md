# Atlas

Atlas is the primary natural-language control surface. The frontend currently supports local drafts and predefined prompt suggestions, plus an optional planning request when `VITE_ATLAS_API_URL` is configured. It does not execute planned actions.

## Frontend Implementation — Atlas Home

### Components
- `AtlasPage`: primary command interface.
- `Textarea`: reusable text input.
- `Card`: reusable surface component.
- `atlasPrompts`: predefined quick actions.

### State
- `useAtlasDraftStore` manages conversations, drafts and model preferences.
- Conversation data persists in browser local storage across navigation and reloads.
- Quick actions append without replacing existing text.
- Local storage contains client-side conversation drafts and preferences; it is not secure or server synchronized.

### Business rules
- Never simulate successful AI execution.
- Sending is enabled only when the Atlas plan API URL is configured.
- Planning responses are shown as proposed plans; planned actions are not executed.
- Quick actions are suggestions, not executed tasks.

### Pending
- Server-side conversation history.
- Provider availability and model routing.
- Attachments.
- Task execution and approval.
- Daily Briefing.
- Proactive recommendations.

### Verification
- `npm run build`: passed.
- `npm run lint`: passed.
- Interactive UI checks for draft persistence, prompt appending, clearing and theme behavior remain pending.

## Conversation Workspace

### Components
- `AtlasConversationSidebar`: local conversation drafts.
- `AtlasModelSelector`: provider preference.
- `AtlasPage`: command workspace.

### State
- Each conversation has a unique ID, independent draft and model preference.
- Conversations persist locally.
- Storage version 1 migrates the legacy single-draft format.

### Business rules
- Only the active conversation is updated.
- Switching conversations preserves drafts and model choices.
- Deletion requires confirmation.
- At least one conversation remains available.
- No simulated AI responses or task execution.

### Pending
- Real conversation messages and backend integration.
- Provider availability and model routing.
- Secure database storage.
- Task execution and approval UI.

### Verification
- `npm run build`: passed.
- `npm run lint`: passed.
- Store runtime checks passed for migration, conversation isolation, model persistence, delete behavior and last-conversation fallback.
- Browser UI checks remain pending.

## Atlas Command Engine
- Added a typed planning API contract with runtime response validation and a 60-second timeout.
- Per-conversation plan requests track pending, success and error states without persisting fake results.
- Drafts are cleared after success only when the submitted conversation still contains the exact submitted text.
- Planning remains separate from executing any external action.
- Build/lint and submitted-draft guard checks pass; backend/API UI checks remain pending.

## Unified Sidebar — UI/UX revision

### Design
- ChatGPT-inspired navigation layout.
- One global sidebar instead of two sidebars.
- Atlas conversations integrated into global navigation.
- Full sidebar hide/show behavior.
- Persistent sidebar preference.
- New conversation available from every page.
- Conversations sorted by last modification.
- Minimal Atlas workspace without an in-page conversation sidebar.

### Reused logic
- Existing Zustand layout store.
- Existing Atlas conversation store.
- Existing application router.

### Constraints
- No duplicate conversation state.
- No fake AI responses.
- Preserve existing drafts.
- Maintain AI OS visual identity.

### Verification
- `npm run build`: passed.
- `npm run lint`: passed.
- Browser UI checks remain pending.

## Compact command composer
- Reduced the command textarea to a compact, single-row starting height.
- Moved the per-conversation model selector into the composer’s bottom action row.
- Kept engine status visible and submission disabled until integration is available.
- Build and lint pass; visual browser review remains pending.
