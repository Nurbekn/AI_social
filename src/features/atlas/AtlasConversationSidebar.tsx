import { MessageSquare, Trash2 } from "lucide-react";
import { useLocation, useNavigate } from "react-router-dom";

import { useAtlasDraftStore } from "./useAtlasDraftStore";

function getTitle(draft: string) {
  return draft.trim().replace(/\s+/g, " ") || "Nomsiz suhbat";
}

export function AtlasConversationSidebar({ onNavigate }: { onNavigate: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const conversations = useAtlasDraftStore((state) => state.conversations);
  const activeId = useAtlasDraftStore((state) => state.activeId);
  const selectConversation = useAtlasDraftStore((state) => state.selectConversation);
  const deleteConversation = useAtlasDraftStore((state) => state.deleteConversation);
  const sortedConversations = [...conversations].sort((a, b) => b.updatedAt - a.updatedAt);

  function openConversation(id: string) {
    selectConversation(id);
    navigate("/");
    onNavigate();
  }

  function handleDelete(id: string) {
    if (window.confirm("Suhbatni o‘chirmoqchimisiz?")) deleteConversation(id);
  }

  return (
    <section className="sidebar-conversations" aria-label="Atlas suhbatlari">
      <h2 className="navigation-label">Suhbatlar</h2>
      {sortedConversations.map((item) => {
        const isActive = location.pathname === "/" && item.id === activeId;
        return (
          <div key={item.id} className={`sidebar-conversation ${isActive ? "is-active" : ""}`}>
            <button
              type="button"
              className="sidebar-conversation-select"
              title={getTitle(item.title || item.draft)}
              aria-current={isActive ? "true" : undefined}
              onClick={() => openConversation(item.id)}
            >
              <MessageSquare size={15} />
              <span>{getTitle(item.title || item.draft)}</span>
            </button>
            <button
              type="button"
              className="sidebar-conversation-delete"
              title="Suhbatni o‘chirish"
              aria-label="Suhbatni o‘chirish"
              onClick={() => handleDelete(item.id)}
            >
              <Trash2 size={14} />
            </button>
          </div>
        );
      })}
    </section>
  );
}
