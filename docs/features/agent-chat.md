# Individual Agent Chat

## Purpose
Provide a dedicated local workspace for drafting tasks for individual agents.

## Architecture
- `AgentChatPage`: individual workspace and temporary model selector.
- `useAgentDefinition`: shared lookup for catalog, Atlas and custom agents.
- `useAgentChatStore`: persistent per-agent drafts and chat model preferences.
- `CommandComposer`: shared Atlas and agent composer UI.

## Business rules
- Each agent has an independent draft and temporary model preference.
- `Default` inherits the agent's saved Prompt Studio model preference.
- A chat model override does not modify the agent configuration.
- Quick actions append to an existing draft.
- Custom agents use the same chat interface.
- Atlas retains its dedicated workspace and composer.
- No simulated AI responses or task execution.

## Routes
- `/agents/:agentId/chat`
- Atlas profile conversations return to `/`.

## Pending
- Real AI messages and streaming.
- Multiple conversations per agent.
- Attachments and agent task execution.
- Secure storage, runtime model routing and agent memory.

## Verification
- `npm run build`: passed.
- `npm run lint`: passed.
- `npm run dev` on port 5174: started successfully.
- Agent chat store runtime checks passed for per-agent isolation, append, clear, persistence and no Prompt Studio configuration mutation.
- Browser UI checks remain pending.
