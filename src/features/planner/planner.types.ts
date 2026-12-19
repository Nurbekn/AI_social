export type TaskStatus =
  | "scheduled"
  | "running"
  | "completed"
  | "failed"
  | "cancelled"
  | "awaiting_approval"
  | "deferred"
  | "paused";

export type TaskPlatform = "telegram" | "instagram" | "internal";

export interface PlannerTask {
  id: string;
  kind?: string;
  canCancel?: boolean;
  draftId?: string | null;
  pinned?: boolean;
  mediaStatus?: "ready" | "auto" | "text-only";
  title: string;
  failureReason?: string;
  assignedAgent: string;
  scheduledAt: string;
  status: TaskStatus;
  platform: TaskPlatform;
}

export const taskStatusLabels: Record<TaskStatus, string> = {
  deferred: "Kechiktirilgan",
  paused: "To‘xtatilgan",
  scheduled: "Rejada",
  running: "Bajarilmoqda",
  completed: "Bajarildi",
  failed: "Xatolik",
  cancelled: "Bekor qilingan",
  awaiting_approval: "Tasdiqlash kutilmoqda",
};
