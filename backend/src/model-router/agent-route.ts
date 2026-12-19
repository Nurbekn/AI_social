import type {
  ModelPreference,
  ModelRequest,
} from './provider.types';
import { taskForAgent } from './task-models';

import type {
  DatabaseService,
} from '../database/database.service';

import { ATLAS_ID } from '../atlas/atlas.identity';

type AgentSettings = {
  id?: string;
  catalogKey?: string | null;
  model: 'AUTO' | 'GPT' | 'GEMINI';
  modelId?: string | null;
};

export function agentRoute(
  agent: AgentSettings,
  override?: ModelPreference,
): Pick<
  ModelRequest,
  'preference' |
  'modelId' |
  'activityAgentId' |
  'task'
> {
  const configured =
    agent.model === 'GPT'
      ? 'gpt'
      : agent.model === 'GEMINI'
        ? 'gemini'
        : 'auto';

  const preference =
    override && override !== 'auto'
      ? override
      : configured;

  return {
    preference,

    modelId:
      preference !== 'auto' &&
      preference === configured
        ? agent.modelId ?? undefined
        : undefined,

    activityAgentId: agent.id,
    task: taskForAgent(agent.catalogKey),
  };
}

export async function atlasRoute(
  db: DatabaseService,
  override?: ModelPreference,
) {
  const atlas = await db.agent.findUnique({
    where: { id: ATLAS_ID },
    select: {
      id: true,
      model: true,
      modelId: true,
    },
  });

  return agentRoute(
    atlas ?? { id: ATLAS_ID, model: 'AUTO' },
    override,
  );
}
