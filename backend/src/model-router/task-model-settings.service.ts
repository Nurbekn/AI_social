import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { TaskKind } from './task-models';

export function prioritizeModel(
  candidates: readonly string[],
  preferred?: string | null,
): string[] {
  const available = [...new Set(candidates)];

  if (!preferred || !available.includes(preferred)) {
    return available;
  }

  return [preferred, ...available.filter(id => id !== preferred)];
}

@Injectable()
export class TaskModelSettingsService {
  constructor(private readonly db: DatabaseService) {}

  get(task: TaskKind) {
    return this.db.taskModelOverride.findUnique({ where: { task } });
  }

  list() {
    return this.db.taskModelOverride.findMany();
  }

  save(
    task: TaskKind,
    geminiModelId: string | null,
    gptModelId: string | null,
  ) {
    const data = { geminiModelId, gptModelId };
    return this.db.taskModelOverride.upsert({
      where: { task },
      create: { task, ...data },
      update: data,
    });
  }
}
