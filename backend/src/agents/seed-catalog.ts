import 'dotenv/config';
import { readFile } from 'node:fs/promises';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client';
import { ATLAS_SYSTEM_PROMPT } from '../atlas/atlas.prompt';

interface CatalogAgent {
  catalogKey: string;
  name: string;
  description: string;
  department: string;
  systemPrompt: string;
  model: 'AUTO';
}

const ATLAS_ID = '00000000-0000-4000-8000-000000000001';
const EXPECTED_KEYS = [
  'research',
  'trend-analyst',
  'content-strategist',
  'copywriter',
  'designer',
  'video-editor',
  'growth-analyst',
  'community-manager',
];

async function main() {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) throw new Error('DATABASE_URL missing');
  const url = new URL(connectionString);
  if (
    url.pathname !== '/ai_os_v2' ||
    url.hostname !== '127.0.0.1' ||
    !Number(url.port)
  )
    throw new Error('Expected local V2 database');

  const raw = await readFile('prisma/agent-catalog.json', 'utf8');
  const catalog: unknown = JSON.parse(raw);
  if (!Array.isArray(catalog) || catalog.length !== EXPECTED_KEYS.length)
    throw new Error('Invalid agent catalog');
  const entries = catalog as CatalogAgent[];
  if (
    new Set(entries.map((agent) => agent.catalogKey)).size !==
      EXPECTED_KEYS.length ||
    entries.some(
      (agent) =>
        !EXPECTED_KEYS.includes(agent.catalogKey) ||
        typeof agent.name !== 'string' ||
        !agent.name.trim() ||
        typeof agent.description !== 'string' ||
        typeof agent.department !== 'string' ||
        typeof agent.systemPrompt !== 'string' ||
        !agent.systemPrompt.trim() ||
        agent.systemPrompt.length > 12000 ||
        agent.model !== 'AUTO',
    )
  )
    throw new Error('Invalid agent catalog');

  const adapter = new PrismaPg({ connectionString });
  const db = new PrismaClient({ adapter });
  try {
    await db.$transaction(async (tx) => {
      await tx.agent.upsert({
        where: { id: ATLAS_ID },
        update: { catalogKey: 'atlas' },
        create: {
          id: ATLAS_ID,
          catalogKey: 'atlas',
          name: 'Atlas',
          description: 'AI OS Director',
          department: 'management',
          systemPrompt: ATLAS_SYSTEM_PROMPT,
          model: 'AUTO',
          modelId: null,
        },
      });
      for (const agent of entries) {
        await tx.agent.upsert({
          where: { catalogKey: agent.catalogKey },
          update: {},
          create: {
            catalogKey: agent.catalogKey,
            name: agent.name,
            description: agent.description,
            department: agent.department,
            systemPrompt: agent.systemPrompt,
            model: agent.model,
          },
        });
      }
    });
    console.log('Agent catalog initialized');
    console.table(
      await db.agent.findMany({
        select: {
          catalogKey: true,
          name: true,
          model: true,
          promptRevision: true,
        },
      }),
    );
  } finally {
    await db.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error(
    'Agent seeding failed',
    error instanceof Error ? error.name : 'Unknown error',
  );
  process.exitCode = 1;
});
