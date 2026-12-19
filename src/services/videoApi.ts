import {
  videoStatusLabels,
  type VideoJob,
  type VideoStage,
} from "../features/studio/video.types";

const API_URL = (import.meta.env.VITE_ATLAS_API_URL ?? "").trim().replace(/\/+$/, "");

export const isVideoConfigured = Boolean(API_URL);

function isStatus(value: unknown): boolean {
  return typeof value === "string"
    && Object.prototype.hasOwnProperty.call(videoStatusLabels, value);
}

function isVideoStage(value: unknown): value is VideoStage {
  if (!value || typeof value !== "object") return false;
  const stage = value as Record<string, unknown>;
  return typeof stage.id === "string"
    && typeof stage.title === "string"
    && isStatus(stage.status);
}

function isVideoJob(value: unknown): value is VideoJob {
  if (!value || typeof value !== "object") return false;
  const job = value as Record<string, unknown>;
  return typeof job.id === "string"
    && typeof job.title === "string"
    && typeof job.sourceTitle === "string"
    && typeof job.hasPreview === "boolean"
    && isStatus(job.status)
    && (job.platform === "telegram" || job.platform === "instagram")
    && Array.isArray(job.stages)
    && job.stages.every(isVideoStage);
}

export async function getVideoJobs(signal?: AbortSignal): Promise<VideoJob[]> {
  if (!isVideoConfigured) throw new Error("Video Engine ulanmagan.");
  const response = await fetch(`${API_URL}/studio/videos`, { signal });
  if (!response.ok) throw new Error("Video loyihalarini yuklab bo‘lmadi.");
  const data: unknown = await response.json();
  if (!Array.isArray(data) || !data.every(isVideoJob)) {
    throw new Error("Video Engine noto‘g‘ri javob qaytardi.");
  }
  return data;
}

export function getVideoPreviewUrl(id: string) {
  return `${API_URL}/studio/videos/${encodeURIComponent(id)}/preview`;
}
