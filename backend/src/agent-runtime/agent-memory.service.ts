import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { Prisma } from '../generated/prisma/client';
import type { SaveAgentMemoryDto } from './agent-runtime.dto';
import { memoryTerms, memoryScore } from './memory-ranking';

@Injectable()
export class AgentMemoryService {
  constructor(private readonly db: DatabaseService) {}

  list(after?: string) {
    return this.db.agentMemory.findMany({
      where: { archivedAt: null, ...(after ? { id: { gt: after } } : {}) },
      orderBy: { id: 'asc' },
      take: 100,
    });
  }

  async save(dto: SaveAgentMemoryDto, id?: string) {
    const agentId = dto.agentId ?? null;
    const brandId = dto.brandId ?? null;
    if (
      agentId &&
      !(await this.db.agent.findUnique({
        where: { id: agentId },
        select: { id: true },
      }))
    )
      throw new NotFoundException('Agent not found');
    if (
      brandId &&
      !(await this.db.brandProfile.findUnique({
        where: { id: brandId },
        select: { id: true },
      }))
    )
      throw new NotFoundException('Brand not found');
    const data = {
      agentId,
      brandId,
      kind: dto.kind,
      content: dto.content.trim(),
      provenance: dto.provenance.trim(),
    };
    if (!id) return this.db.agentMemory.create({ data });
    return this.db.$transaction(async (tx) => {
      const updated = await tx.agentMemory.updateMany({
        where: { id, archivedAt: null },
        data,
      });
      if (!updated.count) throw new NotFoundException('Memory not found');
      return tx.agentMemory.findUniqueOrThrow({ where: { id } });
    });
  }

  async archive(id: string) {
    const updated = await this.db.agentMemory.updateMany({
      where: { id, archivedAt: null },
      data: { archivedAt: new Date() },
    });
    if (!updated.count) throw new NotFoundException('Memory not found');
    return { status: 'ARCHIVED' };
  }

  async relevant(agentId: string, brandId: string | null, task: string) {
    const words = memoryTerms(task).slice(0, 16);

    const scope: Prisma.AgentMemoryWhereInput = {
      archivedAt: null,
      AND: [
        { OR: [{ agentId: null }, { agentId }] },
        { OR: [{ brandId: null }, { brandId }] },
      ],
    };

    const orderBy = [
      { updatedAt: 'desc' as const },
      { id: 'asc' as const },
    ];

    const [preferences, matches, recent] = await Promise.all([
      this.db.agentMemory.findMany({
        where: { ...scope, kind: 'preference' },
        orderBy,
        take: 6,
      }),
      words.length
        ? this.db.agentMemory.findMany({
            where: {
              ...scope,
              kind: { not: 'preference' },
              OR: words.map(word => ({
                content: { contains: word, mode: 'insensitive' },
              })),
            },
            orderBy,
            take: 100,
          })
        : Promise.resolve([]),
      this.db.agentMemory.findMany({
        where: { ...scope, kind: { not: 'preference' } },
        orderBy,
        take: 40,
      }),
    ]);

    const candidates = [
      ...new Map(
        [...matches, ...recent].map(memory => [memory.id, memory]),
      ).values(),
    ];
    const now = Date.now();
    const ranked = candidates
      .map(memory => ({
        memory,
        score: memoryScore(task, memory, agentId, brandId, now),
      }))
      .filter(item => item.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 12 - preferences.length)
      .map(item => item.memory);

    return [...preferences, ...ranked];
  }
}
