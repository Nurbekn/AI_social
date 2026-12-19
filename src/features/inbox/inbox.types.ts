export const inboxLabels = {
  briefing: "Kunlik hisobot",
  meeting: "Haftalik yig‘ilish",
  opportunity: "Imkoniyat",
  issue: "Tizim xabari",
  approval: "Tasdiqlash so‘rovi",
  crisis: "Jiddiy ogohlantirish",
  result: "Ijro natijasi",
} as const;

export type InboxKind = keyof typeof inboxLabels;
export type InboxPriority = "low" | "normal" | "high" | "critical";
export type InboxStatus = "unread" | "read" | "acknowledged" | "resolved" | "archived";

export interface InboxItem {
  id: string;
  kind: InboxKind;
  priority: InboxPriority;
  status: InboxStatus;
  title: string;
  message: string;
  origin: string;
  reference: string | null;
  nextAction: string;
  createdAt: string;
}

export const inboxPriorityLabels: Record<InboxPriority, string> = {
  low: "Past",
  normal: "Oddiy",
  high: "Muhim",
  critical: "Jiddiy",
};

export const inboxStatusLabels: Record<InboxStatus, string> = {
  unread: "O‘qilmagan",
  read: "O‘qilgan",
  acknowledged: "Ko‘rib chiqilgan",
  resolved: "Hal qilingan",
  archived: "Arxivlangan",
};

const UUID_RE = /\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi;

export function translateInboxText(raw: string): string {
  if (!raw) return "";
  return raw
    .replace(/Daily publication limit reached/gi, "Kunlik nashr limiti to‘lgan")
    .replace(/BUSINESS_PEER_INVALID/gi, "Telegram Business ulanish xatosi")
    .replace(/BLOCKED_BEFORE_SUBMISSION/gi, "Nashr oldidan to‘xtatilgan")
    .replace(/ZERNIO_POST_FAILED/gi, "Instagramga joylash muvaffaqiyatsiz tugadi")
    .replace(/Emergency stop/gi, "Favqulodda to‘xtatish")
    .replace(/Office is paused/gi, "Ofis vaqtincha to‘xtatilgan")
    .replace(UUID_RE, "")
    .replace(/\s{2,}/g, " ")
    .replace(/\s+([.,;:])/g, "$1")
    .trim();
}
