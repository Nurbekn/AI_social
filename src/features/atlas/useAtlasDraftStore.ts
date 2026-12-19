import { create } from "zustand";
import { persist } from "zustand/middleware";

import type { AtlasConversation, ModelPreference } from "./atlas.types";

interface AtlasDraftState {
  conversations: AtlasConversation[];
  activeId: string;
  newConversation: () => void;
  selectConversation: (id: string) => void;
  deleteConversation: (id: string) => void;
  setDraft: (draft: string) => void;
  clearSubmittedDraft: (id: string, submittedDraft: string) => void;
  appendPrompt: (prompt: string) => void;
  clearDraft: () => void;
  setModel: (model: ModelPreference) => void;
  setModelVariant: (modelVariant: string | undefined) => void;
}

function createConversation(id: string = crypto.randomUUID(), draft = ""): AtlasConversation {
  return { id, draft, model: "auto", updatedAt: Date.now() };
}

function isEmptyUntitled(item: AtlasConversation) {
  return !item.title && !item.draft.trim();
}

function deduplicateEmptyConversations({ conversations, activeId }: Pick<AtlasDraftState, "conversations" | "activeId">) {
  const empty = conversations.filter(isEmptyUntitled);
  const retained = empty.find((item) => item.id === activeId) ?? empty[0];
  return {
    conversations: empty.length > 1
      ? conversations.filter((item) => item === retained || !isEmptyUntitled(item))
      : conversations,
    activeId,
  };
}

function updateActive(
  state: AtlasDraftState,
  patch: Partial<Pick<AtlasConversation, "draft" | "model" | "modelVariant">>,
) {
  return deduplicateEmptyConversations({
    conversations: state.conversations.map((item) =>
      item.id === state.activeId ? { ...item, ...patch, updatedAt: Date.now() } : item,
    ),
    activeId: state.activeId,
  });
}

const initialConversation = createConversation("initial");

export const useAtlasDraftStore = create<AtlasDraftState>()(
  persist(
    (set) => ({
      conversations: [initialConversation],
      activeId: initialConversation.id,

      newConversation: () => set((state) => {
        const cleaned = deduplicateEmptyConversations(state);
        const existing = cleaned.conversations.find(isEmptyUntitled);
        if (existing) return { ...cleaned, activeId: existing.id };
        const conversation = createConversation();
        return {
          conversations: [conversation, ...state.conversations],
          activeId: conversation.id,
        };
      }),

      selectConversation: (id) => set((state) => {
        const exists = state.conversations.some((item) => item.id === id);
        return exists ? { activeId: id } : state;
      }),

      deleteConversation: (id) => set((state) => {
        const conversations = state.conversations.filter((item) => item.id !== id);
        if (!conversations.length) {
          const conversation = createConversation();
          return { conversations: [conversation], activeId: conversation.id };
        }
        return {
          conversations,
          activeId: state.activeId === id ? conversations[0].id : state.activeId,
        };
      }),

      setDraft: (draft) => set((state) => updateActive(state, { draft })),

      clearSubmittedDraft: (id, submittedDraft) => set((state) => deduplicateEmptyConversations({
        activeId: state.activeId,
        conversations: state.conversations.map((item) =>
          item.id === id
            ? {
                ...item,
                title: item.title ?? submittedDraft.trim().replace(/\s+/g, ' ').slice(0, 72),
                draft: item.draft === submittedDraft ? '' : item.draft,
                updatedAt: Date.now(),
              }
            : item,
        ),
      })),

      appendPrompt: (prompt) => set((state) => {
        const current = state.conversations.find((item) => item.id === state.activeId)?.draft.trim();
        const draft = current ? `${current}\n\n${prompt}` : prompt;
        return updateActive(state, { draft });
      }),

      clearDraft: () => set((state) => updateActive(state, { draft: "" })),
      setModel: (model) => set((state) => updateActive(state, { model })),
      setModelVariant: (modelVariant) => set((state) => updateActive(state, { modelVariant })),
    }),
    {
      name: "ai-os-atlas-draft",
      version: 2,
      partialize: (state) => ({
        conversations: state.conversations,
        activeId: state.activeId,
      }),
      migrate: (persisted: unknown, version) => {
        if (version === 1) {
          return deduplicateEmptyConversations(persisted as Pick<AtlasDraftState, "conversations" | "activeId">);
        }
        const oldDraft = typeof persisted === "object"
          && persisted !== null
          && "draft" in persisted
          && typeof persisted.draft === "string"
          ? persisted.draft
          : "";
        const conversation = createConversation("initial", oldDraft);
        return { conversations: [conversation], activeId: conversation.id };
      },
    },
  ),
);
