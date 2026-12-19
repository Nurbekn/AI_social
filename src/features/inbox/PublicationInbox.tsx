import { useEffect, useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, RefreshCw } from "lucide-react";
import { useOwnerSession } from "../../services/apiClient";
import { publishingApi, type InboxPublication } from "../../services/publishingApi";
import { translateInboxText } from "./inbox.types";

const statusLabels: Record<InboxPublication["status"], string> = {
  PENDING: "Tayyorlanmoqda",
  PUBLISHING: "Nashr jarayonida",
  FAILED: "Xatolik",
  UNCERTAIN: "Tasdiqlanmagan",
};

const RECENT_WINDOW_MS = 24 * 60 * 60 * 1000;

function isRecentPublication(item: InboxPublication): boolean {
  const stamp = (item as InboxPublication & { createdAt?: string }).createdAt;
  if (!stamp || !Number.isFinite(Date.parse(stamp))) {
    // Keep active in-flight items even if createdAt isn't returned; hide old FAILED when timestamped > 24h
    return item.status !== "FAILED";
  }
  return Date.now() - Date.parse(stamp) <= RECENT_WINDOW_MS;
}

export function PublicationInbox() {
  const authorized = useOwnerSession();
  return authorized ? <PublicationAttention /> : null;
}

function PublicationAttention() {
  const [data, setData] = useState<InboxPublication[]>();
  const [error, setError] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let active = true;
    publishingApi.inbox().then(
      ({ publications }) => {
        if (active) {
          setData(publications);
          setError(false);
        }
      },
      () => {
        if (active) setError(true);
      },
    );
    return () => {
      active = false;
    };
  }, [revision]);

  if (error || !data) return null;

  const recent = data.filter(isRecentPublication);
  if (recent.length === 0) return null;

  return (
    <div className="inbox-pub-banner" role="region" aria-label="So‘nggi nashr urinishlari">
      <div className="inbox-pub-banner-row">
        <button
          type="button"
          className="inbox-pub-toggle"
          aria-expanded={expanded}
          onClick={() => setExpanded((v) => !v)}
        >
          <AlertTriangle size={15} aria-hidden="true" />
          <span>
            Oxirgi 24 soatda <strong>{recent.length} ta</strong> nashr urinishi e’tibor talab qiladi
          </span>
          {expanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
        </button>
        <button
          type="button"
          className="inbox-pub-refresh"
          aria-label="Nashr holatini yangilash"
          title="Nashr holatini yangilash"
          onClick={() => setRevision((value) => value + 1)}
        >
          <RefreshCw size={14} aria-hidden="true" />
        </button>
      </div>

      {expanded && (
        <ul className="inbox-pub-list">
          {recent.map((item) => {
            const reason = item.attempts[0]?.reason
              ? translateInboxText(item.attempts[0].reason)
              : null;
            return (
              <li key={item.id}>
                <span className="inbox-pub-platform">
                  {item.platform === "instagram" ? "Instagram" : "Telegram"}
                </span>
                <span className="inbox-pub-status">{statusLabels[item.status]}</span>
                {reason && <span className="inbox-pub-reason">{reason}</span>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
