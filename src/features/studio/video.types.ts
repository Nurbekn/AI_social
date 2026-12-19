export const videoStatusLabels = {
  queued: "Navbatda",
  running: "Bajarilmoqda",
  completed: "Tayyor",
  failed: "Xatolik",
  cancelled: "Bekor qilingan",
} as const;

export type VideoStatus = keyof typeof videoStatusLabels;

export interface VideoStage {
  id: string;
  title: string;
  status: VideoStatus;
}

export interface VideoJob {
  id: string;
  title: string;
  sourceTitle: string;
  platform: "telegram" | "instagram";
  status: VideoStatus;
  stages: VideoStage[];
  hasPreview: boolean;
}
