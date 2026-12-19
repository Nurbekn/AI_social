import {
  taskStatusLabels,
  type PlannerTask,
} from "../features/planner/planner.types";

import { apiRequest } from './apiClient';

function isPlannerTask(value: unknown): value is PlannerTask {
  if (!value || typeof value !== "object") return false;

  const task = value as Record<string, unknown>;
  return typeof task.id === "string"
    && typeof task.title === "string"
    && (task.failureReason === undefined || typeof task.failureReason === "string")
    && typeof task.assignedAgent === "string"
    && typeof task.scheduledAt === "string"
    && Number.isFinite(Date.parse(task.scheduledAt))
    && typeof task.status === "string"
    && Object.hasOwn(taskStatusLabels, task.status)
    && ["telegram", "instagram", "internal"].includes(String(task.platform));
}

export async function getPlannerTasks(date: string, signal?: AbortSignal) {
  const data = await apiRequest<{ tasks: unknown; timezone: string; schedulerEnabled: boolean }>(
    `/api/atlas/planner?date=${encodeURIComponent(date)}`, 'GET', 30000, undefined, 'json', signal,
  );
  if (!Array.isArray(data.tasks) || !data.tasks.every(isPlannerTask)) {
    throw new Error("Planner noto‘g‘ri ma’lumot qaytardi.");
  }
  return { ...data, tasks: data.tasks as PlannerTask[] };
}

export function pinPlannerSlotDraft(slotId: string, draftId: string | null) {
  return apiRequest<{ id: string; draftId: string | null }>(
    `/api/office/slots/${encodeURIComponent(slotId)}/draft`,
    'PATCH',
    15000,
    { draftId },
  );
}
