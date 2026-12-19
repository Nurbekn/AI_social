import {
  BadRequestException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { isUUID } from 'class-validator';
import { DatabaseService } from '../database/database.service';
import { ResearchService } from './research.service';
import { brandResearch } from './brand-research';
import { publicUrl } from './public-url';
import { words } from './source-adapters';

export const researchTools = [
  {
    name: 'research.search',
    description: 'Search stored evidence by query; no live search',
    key: 'query',
  },
  {
    name: 'research.discover',
    description: 'Check configured broad search capability',
    key: 'query',
  },
  {
    name: 'research.read',
    description: 'Read one stored evidence record by ID',
    key: 'id',
  },
  {
    name: 'research.compare',
    description: 'Read up to three stored evidence records side by side',
    key: 'ids',
  },
  {
    name: 'research.retrieve',
    description:
      'Refresh an enabled exact source URL subject to freshness and rate limits',
    key: 'url',
  },
  {
    name: 'research.previous',
    description: 'Read previous completed research for the current brand',
    key: 'id',
  },
] as const;

@Injectable()
export class ResearchToolsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly sources: ResearchService,
  ) {}

  async execute(
    agentId: string,
    brandId: string | null,
    name: string,
    input: unknown,
  ) {
    const definition = researchTools.find((tool) => tool.name === name);
    if (
      !definition ||
      !input ||
      typeof input !== 'object' ||
      Array.isArray(input) ||
      Object.keys(input).length !== 1 ||
      !Object.hasOwn(input, definition.key)
    )
      throw new BadRequestException('Invalid research tool arguments');
    const arg = (input as Record<string, unknown>)[definition.key];
    const brand = brandId
      ? await this.db.brandProfile.findUnique({ where: { id: brandId } })
      : null;
    if (brandId && !brand)
      throw new ForbiddenException('Research brand unavailable');
    const excluded =
      brandResearch(brand?.researchPriorities).excludedSourceIds ?? [];
    const scope = {
      OR: [{ sourceId: null }, { sourceId: { notIn: excluded } }],
    };
    if (name === 'research.discover' || name === 'research.search') {
      if (typeof arg !== 'string' || arg.length > 200 || !arg.trim())
        throw new BadRequestException('Invalid research query');
      if (name === 'research.discover')
        return {
          status: 'UNAVAILABLE',
          evidenceIds: [],
          limitation: 'Broad web search is not configured',
        };
      const terms = [...words(arg)].slice(0, 8);
      const results = await this.db.researchItem.findMany({
        where: {
          AND: [
            scope,
            {
              OR: terms.flatMap((term) => [
                { title: { contains: term, mode: 'insensitive' as const } },
                { summary: { contains: term, mode: 'insensitive' as const } },
              ]),
            },
          ],
        },
        orderBy: { collectedAt: 'desc' },
        take: 3,
      });
      return {
        status: 'STORED',
        evidenceIds: results.map(({ id }) => id),
        sources: results.map(this.excerpt),
      };
    }
    if (name === 'research.retrieve') {
      if (typeof arg !== 'string')
        throw new BadRequestException('Source URL required');
      let url: string;
      try {
        url = publicUrl(arg, true).href;
      } catch {
        throw new BadRequestException('Invalid public source URL');
      }
      const source = await this.db.researchSource.findUnique({
        where: { url },
      });
      if (
        !source?.enabled ||
        !source.validatedAt ||
        excluded.includes(source.id)
      )
        throw new ForbiddenException(
          'This exact source is outside the approved scope',
        );
      const collection = await this.sources.collect(source.id);
      const results = await this.db.researchItem.findMany({
        where: { sourceId: source.id },
        orderBy: { collectedAt: 'desc' },
        take: 2,
      });
      return {
        status: collection[0]?.status,
        collection,
        evidenceIds: results.map(({ id }) => id),
        sources: results.map(this.excerpt),
      };
    }
    if (name === 'research.previous') {
      if (typeof arg !== 'string' || !isUUID(arg))
        throw new BadRequestException('Invalid run ID');
      // Context produced before source scoping may contain evidence an owner has since excluded.
      if (excluded.length)
        return {
          status: 'UNAVAILABLE',
          evidenceIds: [],
          limitation:
            'Prior runs are unavailable for brands with source exclusions',
        };
      const run = await this.db.agentRun.findFirst({
        where: { id: arg, agentId, brandId, status: 'COMPLETED' },
        select: { output: true, completedAt: true },
      });
      return {
        status: run ? 'STORED' : 'UNAVAILABLE',
        evidenceIds: [],
        summary: run?.output?.slice(0, 500),
        completedAt: run?.completedAt,
      };
    }
    const ids: unknown[] =
      name === 'research.read' ? [arg] : Array.isArray(arg) ? arg : [];
    if (
      !ids.length ||
      ids.length > 3 ||
      new Set(ids).size !== ids.length ||
      !ids.every((id): id is string => typeof id === 'string' && isUUID(id))
    )
      throw new BadRequestException('Provide one to three unique evidence IDs');
    const results = await this.db.researchItem.findMany({
      where: { id: { in: ids }, ...scope },
      take: 3,
    });
    return {
      status: 'STORED',
      evidenceIds: results.map(({ id }) => id),
      sources: results.map(this.excerpt),
    };
  }

  private excerpt(
    this: void,
    item: {
      id: string;
      title: string;
      summary: string;
      source: string;
      url: string;
      canonicalUrl: string | null;
      originalUrl: string | null;
      collectedAt: Date;
      publishedAt: Date | null;
      eventDate: string | null;
      retrieval: string;
    },
  ) {
    return {
      id: item.id,
      title: item.title.slice(0, 150),
      summary: item.summary.slice(0, 280),
      source: item.source,
      url: item.canonicalUrl ?? item.originalUrl ?? item.url,
      collectedAt: item.collectedAt,
      publishedAt: item.publishedAt,
      eventDate: item.eventDate,
      retrieval: item.retrieval,
    };
  }
}
