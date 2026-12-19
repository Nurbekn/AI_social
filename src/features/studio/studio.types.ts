export type ContentPlatform = "telegram" | "instagram";

export type ContentFormat = "post" | "carousel" | "reel" | "video";

export type ContentStatus =
  | "draft"
  | "ready"
  | "held"
  | "scheduled"
  | "published"
  | "failed"
  | "cancelled";

export type ContentCollection = "studio" | "bank";

export type MediaStatus = "pending" | "ready" | "failed" | "none";

export interface ContentItem {
  id: string;
  title: string;
  caption: string;
  platform: ContentPlatform;
  format: ContentFormat;
  status: ContentStatus;
  collection: ContentCollection;
  mediaStatus: MediaStatus;
  updatedAt: string;
}

export const contentStatusLabels: Record<ContentStatus, string> = {
  draft: "Qoralama",
  ready: "Tayyor",
  held: "To‘xtatilgan",
  scheduled: "Rejalashtirilgan",
  published: "Joylangan",
  failed: "Xatolik",
  cancelled: "Bekor qilingan",
};

export const mediaStatusLabels: Record<MediaStatus, string> = {
  pending: "Tayyorlanmoqda",
  ready: "Tayyor",
  failed: "Xatolik",
  none: "Media mavjud emas",
};
