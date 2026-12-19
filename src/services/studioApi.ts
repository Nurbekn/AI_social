import {
  contentStatusLabels,
  mediaStatusLabels,
} from "../features/studio/studio.types";
import type {
  ContentCollection,
  ContentItem,
} from "../features/studio/studio.types";

const API_URL = (import.meta.env.VITE_ATLAS_API_URL ?? "").trim().replace(/\/+$/, "");

export const isStudioConfigured = Boolean(API_URL);

function isContentItem(value: unknown): value is ContentItem {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return typeof item.id === "string"
    && typeof item.title === "string"
    && typeof item.caption === "string"
    && (item.platform === "telegram" || item.platform === "instagram")
    && typeof item.format === "string"
    && ["post", "carousel", "reel", "video"].includes(item.format)
    && typeof item.status === "string"
    && Object.prototype.hasOwnProperty.call(contentStatusLabels, item.status)
    && typeof item.mediaStatus === "string"
    && Object.prototype.hasOwnProperty.call(mediaStatusLabels, item.mediaStatus)
    && (item.collection === "studio" || item.collection === "bank")
    && typeof item.updatedAt === "string"
    && Number.isFinite(Date.parse(item.updatedAt));
}

export async function getContent(
  collection: ContentCollection,
  signal?: AbortSignal,
): Promise<ContentItem[]> {
  if (!isStudioConfigured) throw new Error("Creative Engine ulanmagan.");

  const params = new URLSearchParams({ collection });
  const response = await fetch(`${API_URL}/studio/content?${params}`, { signal });
  if (!response.ok) throw new Error("Kontentni yuklashda xatolik yuz berdi.");

  const data: unknown = await response.json();
  if (!Array.isArray(data) || !data.every(isContentItem)
    || !data.every((item) => item.collection === collection)) {
    throw new Error("Studio noto‘g‘ri ma’lumot qaytardi.");
  }
  return data;
}
