import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { AgentModel } from "./agents.types";

type ChatModel = AgentModel | "default";

interface AgentChatDraft {
  draft: string;
  model: ChatModel;
}

interface AgentChatState {
  chats: Record<string, AgentChatDraft>;
  setDraft: (agentId: string, draft: string) => void;
  appendPrompt: (agentId: string, prompt: string) => void;
  clearDraft: (agentId: string) => void;
  setModel: (agentId: string, model: ChatModel) => void;
}

export const defaultChat: AgentChatDraft = { draft: "", model: "default" };

function updateChat(state: AgentChatState, agentId: string, patch: Partial<AgentChatDraft>) {
  return {
    chats: {
      ...state.chats,
      [agentId]: { ...(state.chats[agentId] ?? defaultChat), ...patch },
    },
  };
}

export const useAgentChatStore = create<AgentChatState>()(
  persist(
    (set) => ({
      chats: {},
      setDraft: (agentId, draft) => set((state) => updateChat(state, agentId, { draft })),
      appendPrompt: (agentId, prompt) => set((state) => {
        const current = state.chats[agentId]?.draft.trim();
        return updateChat(state, agentId, { draft: current ? `${current}\n\n${prompt}` : prompt });
      }),
      clearDraft: (agentId) => set((state) => updateChat(state, agentId, { draft: "" })),
      setModel: (agentId, model) => set((state) => updateChat(state, agentId, { model })),
    }),
    {
      name: "ai-os-agent-chats",
      version: 1,
      partialize: (state) => ({ chats: state.chats }),
    },
  ),
);
