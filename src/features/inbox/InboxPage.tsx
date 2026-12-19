import { OfficeReport } from "./OfficeReport";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertTriangle,
  Archive,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock,
  Eye,
  Inbox,
  Lightbulb,
  Orbit,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Sun,
  Users,
  X,
} from "lucide-react";

import { useOwnerSession } from "../../services/apiClient";
import { officeApi } from "../../services/officeApi";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { PublicationInbox } from "./PublicationInbox";
import { bulkUpdateInbox, getInbox, getInboxItem, updateInbox } from "../../services/inboxApi";
import { useAtlasDraftStore } from "../atlas/useAtlasDraftStore";
import { formatUzDashDateTime } from "../studio/studioFormat";
import {
  inboxLabels,
  inboxPriorityLabels,
  inboxStatusLabels,
  translateInboxText,
} from "./inbox.types";
import type { InboxItem, InboxStatus } from "./inbox.types";
import "./inbox.css";

const kindIcons = {
  briefing: Sun,
  meeting: Users,
  opportunity: Lightbulb,
  issue: AlertTriangle,
  approval: ShieldCheck,
  crisis: ShieldAlert,
  result: CheckCircle2,
};
const priorityOrder = { critical: 4, high: 3, normal: 2, low: 1 };
const filters = [
  { id: "all", label: "Barchasi" },
  { id: "attention", label: "Muhim" },
  { id: "opportunities", label: "Imkoniyatlar" },
  { id: "reports", label: "Hisobotlar" },
  { id: "archived", label: "Arxiv" },
] as const;
type InboxFilter = (typeof filters)[number]["id"];
type Result =
  | { status: "loading" }
  | { status: "success"; items: InboxItem[] }
  | { status: "error"; message: string };

function matchesFilter(item: InboxItem, filter: InboxFilter): boolean {
  if (item.status === "archived") return filter === "archived";
  if (filter === "archived") return false;
  switch (filter) {
    case "attention":
      return (
        ["unread", "read"].includes(item.status) &&
        (item.priority === "critical" || item.priority === "high")
      );
    case "opportunities":
      return item.kind === "opportunity";
    case "reports":
      return item.kind === "briefing" || item.kind === "meeting";
    default:
      return true;
  }
}

function itemTone(item: InboxItem): "red" | "amber" | "sky" | "emerald" {
  if (item.kind === "crisis" || item.priority === "critical") return "red";
  if (item.kind === "issue" || item.kind === "approval" || item.priority === "high") return "amber";
  if (item.kind === "opportunity") return "sky";
  return "emerald";
}

function cleanOrigin(origin: string): string {
  const translated = translateInboxText(origin);
  return translated || "Tizim";
}

export function InboxPage() {
  const navigate = useNavigate();
  const authorized = useOwnerSession();
  const [timezone, setTimezone] = useState<string>("Asia/Tashkent");
  const [detail, setDetail] = useState<Awaited<ReturnType<typeof getInboxItem>>>();
  const [actionError, setActionError] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState<InboxFilter>("all");
  const [result, setResult] = useState<Result>({ status: "loading" });
  const [revision, setRevision] = useState(0);
  const newConversation = useAtlasDraftStore((state) => state.newConversation);
  const appendPrompt = useAtlasDraftStore((state) => state.appendPrompt);

  useEffect(() => {
    if (!authorized) return;
    const controller = new AbortController();
    getInbox(filter === "archived", controller.signal)
      .then((items) => {
        if (!controller.signal.aborted) setResult({ status: "success", items });
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted) {
          setResult({
            status: "error",
            message: error instanceof Error ? error.message : "Noma’lum xatolik",
          });
        }
      });
    return () => controller.abort();
  }, [authorized, filter, revision]);

  useEffect(() => {
    if (!authorized) return;
    const controller = new AbortController();
    officeApi
      .overview(controller.signal)
      .then((office) => {
        if (office.timezone) setTimezone(office.timezone);
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [authorized]);

  async function mark(item: InboxItem, status: InboxStatus, snoozedUntil?: string) {
    setBusy(true);
    setActionError("");
    try {
      await updateInbox(item.id, status, snoozedUntil);
      refresh();
    } catch {
      setActionError("Xabar holatini o‘zgartirib bo‘lmadi.");
    } finally {
      setBusy(false);
    }
  }

  async function bulkAction(ids: string[], status: "read" | "archived") {
    if (!ids.length) return;
    setBusy(true);
    setActionError("");
    try {
      await bulkUpdateInbox(ids, status);
      refresh();
    } catch {
      setActionError("Ommaviy amalni bajarib bo‘lmadi.");
    } finally {
      setBusy(false);
    }
  }

  async function inspect(item: InboxItem) {
    setBusy(true);
    setActionError("");
    try {
      setDetail(await getInboxItem(item.id));
      if (item.status === "unread") await mark(item, "read");
    } catch {
      setActionError("Xabar tafsilotlarini yuklab bo‘lmadi.");
    } finally {
      setBusy(false);
    }
  }

  const allItems = result.status === "success" ? result.items : [];
  const attentionCount = allItems.filter((item) => matchesFilter(item, "attention")).length;
  const unreadVisibleIds = allItems
    .filter((item) => matchesFilter(item, filter) && item.status === "unread")
    .map((item) => item.id);
  const items = allItems
    .filter((item) => matchesFilter(item, filter))
    .sort((a, b) => {
      const attentionDifference =
        Number(matchesFilter(b, "attention")) - Number(matchesFilter(a, "attention"));
      if (attentionDifference !== 0) return attentionDifference;
      const priorityDifference = priorityOrder[b.priority] - priorityOrder[a.priority];
      return priorityDifference || Date.parse(b.createdAt) - Date.parse(a.createdAt);
    });

  function refresh() {
    setResult({ status: "loading" });
    setRevision((current) => current + 1);
  }

  function askAtlas(item?: InboxItem) {
    newConversation();
    appendPrompt(
      item
        ? `Ushbu xabar bo‘yicha yordam ber: «${translateInboxText(item.title)}» — ${translateInboxText(item.message).slice(0, 180)}`
        : "Bugungi eng muhim muammolarni ko‘rsat.",
    );
    navigate("/");
  }

  return (
    <section className="inbox-page">
      <header className="inbox-header">
        <div>
          <h1>Atlas xabarlari</h1>
          <p>Jamoangizdan muhim xabarlar va hisobotlar.</p>
        </div>
        <div className="inbox-actions">
          {filter !== "archived" && unreadVisibleIds.length > 0 && (
            <button
              type="button"
              className="inbox-bulk-btn inbox-bulk-btn--read"
              disabled={busy || !authorized}
              onClick={() => void bulkAction(unreadVisibleIds, "read")}
            >
              <CheckCheck size={15} aria-hidden="true" />
              Hammasini o‘qildi ({unreadVisibleIds.length})
            </button>
          )}
          {filter !== "archived" && items.length > 0 && (
            <button
              type="button"
              className="inbox-bulk-btn inbox-bulk-btn--archive"
              disabled={busy || !authorized}
              onClick={() =>
                void bulkAction(
                  items.map((item) => item.id),
                  "archived",
                )
              }
            >
              <Archive size={14} aria-hidden="true" />
              Barchasini arxivlash
            </button>
          )}
          <Button
            variant="secondary"
            onClick={refresh}
            disabled={!authorized || result.status === "loading"}
            aria-label="Xabarlarni yangilash"
          >
            <RefreshCw size={16} />
          </Button>
          <Button onClick={() => askAtlas()}>
            <Orbit size={16} />
            Atlas bilan suhbat
          </Button>
        </div>
      </header>

      <PublicationInbox />
      {actionError && (
        <p role="alert" className="inbox-error">
          {actionError}
        </p>
      )}

      {detail && (
        <Card className="inbox-detail-card">
          <div className="inbox-detail-head">
            <div className="inbox-detail-badges">
              <span className="inbox-kind-pill">{inboxLabels[detail.kind]}</span>
              <span className="inbox-date">
                {formatUzDashDateTime(detail.createdAt, timezone)}
              </span>
            </div>
            <button
              type="button"
              className="inbox-icon-btn"
              aria-label="Yopish"
              onClick={() => setDetail(undefined)}
            >
              <X size={16} />
            </button>
          </div>
          <h2>{translateInboxText(detail.title)}</h2>
          <p className="inbox-detail-msg">{translateInboxText(detail.message)}</p>
          {detail.nextAction && (
            <p className="inbox-detail-next">
              <strong>Tavsiya:</strong> {translateInboxText(detail.nextAction)}
            </p>
          )}
          {(detail.kind === "briefing" || detail.kind === "meeting") && (
            <OfficeReport value={detail.evidence} />
          )}
          <div className="inbox-detail-footer">
            {detail.reference?.startsWith("daily-reel-idea:") && (
              <Button onClick={() => navigate("/studio?channel=instagram&tab=reel")}>
                Reels Studio’da ochish
              </Button>
            )}
            <Button variant="secondary" onClick={() => askAtlas(detail)}>
              <Orbit size={15} />
              Atlas bilan muhokama
            </Button>
            <Button variant="ghost" onClick={() => setDetail(undefined)}>
              Yopish
            </Button>
          </div>
        </Card>
      )}

      {result.status === "success" && attentionCount > 0 && filter !== "archived" && (
        <div className="inbox-attention" role="status">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{attentionCount} ta muhim xabar e’tiboringizni talab qiladi.</span>
        </div>
      )}

      <nav className="inbox-filters" aria-label="Xabar kategoriyalari">
        {filters.map((tab) => {
          const count =
            tab.id === "archived"
              ? filter === "archived"
                ? items.length
                : null
              : allItems.filter((item) => matchesFilter(item, tab.id)).length;
          return (
            <button
              key={tab.id}
              type="button"
              className={`inbox-filter-pill ${filter === tab.id ? "is-active" : ""}`}
              aria-pressed={filter === tab.id}
              onClick={() => setFilter(tab.id)}
            >
              <span>{tab.label}</span>
              {count !== null && count > 0 && <span className="inbox-filter-count">{count}</span>}
            </button>
          );
        })}
      </nav>

      {!authorized ? (
        <Card className="inbox-empty">
          <Inbox size={36} />
          <h2>Backend sessiyasini oching</h2>
          <p>Atlas xabarlari va jamoa hisobotlari shu yerda ko‘rsatiladi.</p>
        </Card>
      ) : result.status === "loading" ? (
        <Card>
          <p role="status" className="inbox-loading">
            Xabarlar yuklanmoqda…
          </p>
        </Card>
      ) : result.status === "error" ? (
        <Card className="inbox-empty">
          <p role="alert">{result.message}</p>
          <Button onClick={refresh}>Qayta urinish</Button>
        </Card>
      ) : items.length === 0 ? (
        <Card className="inbox-empty">
          <Inbox size={36} />
          <h2>Xabarlar mavjud emas</h2>
          <p>Ushbu kategoriyada yangi xabar yo‘q.</p>
        </Card>
      ) : (
        <div className="inbox-list">
          {items.map((item) => {
            const Icon = kindIcons[item.kind];
            const tone = itemTone(item);
            const isUnread = item.status === "unread";
            return (
              <Card
                key={item.id}
                className={`inbox-item inbox-item--${tone} ${isUnread ? "is-unread" : ""}`}
                data-priority={item.priority}
              >
                <div className={`inbox-item-icon inbox-item-icon--${tone}`}>
                  <Icon size={19} aria-hidden="true" />
                </div>

                <div className="inbox-item-content">
                  <div className="inbox-item-meta">
                    <span className="inbox-meta-left">
                      {isUnread && <span className="inbox-unread-dot" aria-label="O‘qilmagan" />}
                      <span className={`inbox-kind-pill inbox-kind-pill--${tone}`}>
                        {inboxLabels[item.kind]}
                      </span>
                      <span className="inbox-origin-tag">
                        {cleanOrigin(item.origin)} · {inboxStatusLabels[item.status]}
                      </span>
                    </span>
                    <span className="inbox-date">
                      {formatUzDashDateTime(item.createdAt, timezone)}
                    </span>
                  </div>

                  <h2>{translateInboxText(item.title)}</h2>
                  <p>{translateInboxText(item.message)}</p>

                  <div className="inbox-item-footer">
                    <div className="inbox-primary-actions">
                      <span className="inbox-priority">
                        {item.status === "resolved"
                          ? "Hal qilingan"
                          : inboxPriorityLabels[item.priority]}
                      </span>

                      <button
                        type="button"
                        className="inbox-act-btn inbox-act-btn--view"
                        disabled={busy}
                        onClick={() => void inspect(item)}
                      >
                        <Eye size={13} aria-hidden="true" />
                        Ko‘rish
                      </button>

                      {item.status === "archived" ? (
                        <button
                          type="button"
                          className="inbox-act-btn inbox-act-btn--resolve"
                          disabled={busy}
                          onClick={() => void mark(item, "read")}
                        >
                          <RotateCcw size={13} aria-hidden="true" />
                          Qaytarish
                        </button>
                      ) : (
                        item.status !== "resolved" && (
                          <button
                            type="button"
                            className="inbox-act-btn inbox-act-btn--resolve"
                            disabled={busy}
                            onClick={() => void mark(item, "resolved")}
                          >
                            <Check size={13} aria-hidden="true" />
                            Hal qilindi ✓
                          </button>
                        )
                      )}

                      <button
                        type="button"
                        className="inbox-act-btn inbox-act-btn--atlas"
                        onClick={() => askAtlas(item)}
                      >
                        <Orbit size={13} aria-hidden="true" />
                        Atlas bilan muhokama
                      </button>
                    </div>

                    {item.status !== "archived" && (
                      <div className="inbox-secondary-icons">
                        <button
                          type="button"
                          className="inbox-icon-btn"
                          disabled={busy}
                          title="1 kunga surish"
                          aria-label="1 kunga surish"
                          onClick={() =>
                            void mark(item, item.status, new Date(Date.now() + 86400000).toISOString())
                          }
                        >
                          <Clock size={14} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="inbox-icon-btn"
                          disabled={busy}
                          title="Arxivlash"
                          aria-label="Arxivlash"
                          onClick={() => void mark(item, "archived")}
                        >
                          <Archive size={14} aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
      )}
    </section>
  );
}
