import { BadRequestException } from '@nestjs/common';
import { isUUID } from 'class-validator';

export interface PlanTask {
  key: string;
  agentId: string;
  description: string;
  deliverable: string;
  criteria: string;
  dependencies: string[];
  inputRunIds: string[];
  priority: number;
}

export function parseWorkflowPlan(raw: unknown) {
  const invalid = (reason: string) =>
    new BadRequestException('Invalid workflow plan: ' + reason);
  const record = (value: unknown, keys: string, field: string) => {
    if (
      !value ||
      typeof value !== 'object' ||
      Array.isArray(value) ||
      Object.keys(value).sort().join(',') !== keys
    )
      throw invalid(field + " has missing or unexpected fields");
    return value as Record<string, unknown>;
  };
  const str = (value: unknown, max: number, field: string) => {
    if (typeof value !== 'string' || !value.trim() || value.length > max)
      throw invalid(field + " must contain 1–" + max + " characters");
    return value.trim();
  };
  const list = (value: unknown, max: number, length: number, field: string) => {
    if (!Array.isArray(value) || value.length > max) throw invalid(field + " must be an array with at most " + max + " items");
    const items = Array.from(value, (item: unknown) => str(item, length, field));
    if (new Set(items).size !== items.length) throw invalid(field + " contains duplicates");
    return items;
  };
  const plan = record(raw, 'objective,tasks', 'plan');
  const objective = str(plan.objective, 1500, "objective");
  if (!Array.isArray(plan.tasks) || !plan.tasks.length || plan.tasks.length > 8)
    throw invalid("tasks must contain 1–8 items");
  const tasks: PlanTask[] = Array.from(plan.tasks, (item: unknown, index) => {
    const field = `tasks[${index}]`;
    const task = record(
      item,
      'agentId,criteria,deliverable,dependencies,description,inputRunIds,key,priority',
      field,
    );
    const key = str(task.key, 32, field + ".key");
    const agentId = str(task.agentId, 36, field + ".agentId");
    const inputRunIds = list(task.inputRunIds, 3, 36, field + ".inputRunIds");
    const priority = task.priority;
    if (
      !/^[a-z0-9_-]+$/.test(key) ||
      !isUUID(agentId) ||
      inputRunIds.some((id) => !isUUID(id)) ||
      typeof priority !== 'number' ||
      !Number.isInteger(priority) ||
      priority < 0 ||
      priority > 3
    )
      throw invalid(field + " has an invalid key, agent ID, input run ID or priority");
    return {
      key,
      agentId,
      inputRunIds,
      priority,
      description: str(task.description, 3000, field + ".description"),
      deliverable: str(task.deliverable, 500, field + ".deliverable"),
      criteria: str(task.criteria, 3000, field + ".criteria"),
      dependencies: list(task.dependencies, 3, 32, field + ".dependencies"),
    };
  });
  const unresolved = new Map(tasks.map((task) => [task.key, task]));
  if (unresolved.size !== tasks.length) throw invalid("task keys must be unique");
  if (tasks.some(task => task.dependencies.some(key => !unresolved.has(key))))
    throw invalid("dependency references an unknown task");
  const resolved = new Set<string>();
  while (unresolved.size) {
    const ready = [...unresolved.values()].filter((task) =>
      task.dependencies.every((key) => resolved.has(key)),
    );
    if (!ready.length) throw invalid("task dependencies contain a cycle");
    for (const task of ready) {
      unresolved.delete(task.key);
      resolved.add(task.key);
    }
  }
  return { objective, tasks };
}

export function parseWorkflowReview(output: string) {
  if (output.length > 2500) throw new BadRequestException('Invalid review');
  const parsed: unknown = JSON.parse(output);
  if (
    !parsed ||
    typeof parsed !== 'object' ||
    Object.keys(parsed).sort().join(',') !== 'decision,detail' ||
    !('decision' in parsed) ||
    !('detail' in parsed) ||
    (parsed.decision !== 'accept' &&
      parsed.decision !== 'revise' &&
      parsed.decision !== 'blocked') ||
    typeof parsed.detail !== 'string' ||
    !parsed.detail.trim() ||
    parsed.detail.length > 800
  )
    throw new BadRequestException('Invalid review');
  return { decision: parsed.decision, detail: parsed.detail.trim() };
}
