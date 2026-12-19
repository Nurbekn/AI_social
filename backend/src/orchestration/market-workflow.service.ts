import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { Prisma } from '../generated/prisma/client';
import { localDay, ownerTimezone } from '../atlas-command/owner-intent';
import { TrendService } from '../research/trend.service';
import {
  eventDate,
  fingerprint,
  similarity,
} from '../research/source-adapters';
import type { PlanTask } from './workflow-plan';
import { ResearchIntelligenceService } from '../research/research-intelligence.service';

export interface MarketWorkflow {
  kind: 'market';
  brandRevision: number;
  days: number;
  query?: string;
  region?: string;
  limit: number;
  timezone: string;
}

export interface Evidence {
  id: string;
  title: string;
  summary: string;
  url: string;
  source: string;
  publishedAt: string | null;
  collectedAt: string;
  eventDate?: string | null;
  hasMedia?: boolean;
  decision?: {
    model: string;
    recommendation: string;
    relevance: number;
    usefulness: number;
  };
  relatedArticles?: Array<{
    id: string;
    similarity: number;
  }>;
}

export interface Opportunity {
  topic: string;
  rationale: string;
  audience: string;
  platform: 'telegram' | 'instagram' | 'general';
  format: string;
  angle: string;
  evidenceIds: string[];
  startDate: string;
  endDate: string;
  risks: string[];
  urgent: boolean;
}

export function parseOpportunities(
  output: string,
  evidenceIds: string[],
  limit: number,
  today: string,
): Opportunity[] {
  const value: unknown = JSON.parse(output);
  if (!Array.isArray(value) || value.length > limit)
    throw new Error('Invalid opportunity list');
  const evidence = new Set(evidenceIds);
  const seen: string[] = [];
  const text = (value: unknown, length: number): value is string =>
    typeof value === 'string' && !!value.trim() && value.length <= length;
  return value.map((raw: unknown) => {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw))
      throw new Error('Invalid opportunity');
    const item = raw as Record<string, unknown>;
    const keys = Object.keys(item).sort().join(',');
    const validKeys = [
      'angle,audience,endDate,evidenceIds,format,platform,rationale,risks,startDate,topic',
      'angle,audience,endDate,evidenceIds,format,platform,rationale,risks,startDate,topic,urgent',
    ];
    if (
      !validKeys.includes(keys) ||
      (item.urgent !== undefined && typeof item.urgent !== 'boolean') ||
      !text(item.topic, 200) ||
      !text(item.rationale, 1000) ||
      !text(item.audience, 300) ||
      !text(item.format, 80) ||
      !['telegram', 'instagram', 'general'].includes(String(item.platform)) ||
      !text(item.angle, 700) ||
      !Array.isArray(item.evidenceIds) ||
      !item.evidenceIds.length ||
      new Set(item.evidenceIds).size !== item.evidenceIds.length ||
      item.evidenceIds.length > 6 ||
      item.evidenceIds.some(
        (id: unknown) => typeof id !== 'string' || !evidence.has(id),
      ) ||
      !text(item.startDate, 10) ||
      !text(item.endDate, 10) ||
      !eventDate(item.startDate) ||
      !eventDate(item.endDate) ||
      item.startDate < today ||
      item.endDate < item.startDate ||
      Date.parse(item.endDate) - Date.parse(today) > 60 * 86400000 ||
      !Array.isArray(item.risks) ||
      item.risks.length > 6 ||
      item.risks.some((risk: unknown) => !text(risk, 300))
    )
      throw new Error('Invalid opportunity evidence, dates or fields');
    if (seen.some((topic) => similarity(topic, item.topic as string) >= 0.8))
      throw new Error('Duplicate opportunity');
    seen.push(item.topic);
    return {
      ...(item as unknown as Opportunity),
      urgent: item.urgent === true,
    };
  });
}

@Injectable()
export class MarketWorkflowService {
  constructor(
    private readonly db: DatabaseService,
    private readonly trends: TrendService,
    private readonly intelligence: ResearchIntelligenceService,
  ) {}

  async plan(
    brandId: string,
    input: { query?: string; days?: number; region?: string; limit?: number },
  ) {
    const [brand, agents] = await Promise.all([
      this.db.brandProfile.findUnique({ where: { id: brandId } }),
      this.db.agent.findMany({
        where: {
          catalogKey: {
            in: ['research', 'trend-analyst', 'content-strategist'],
          },
          status: 'ACTIVE',
        },
      }),
    ]);
    if (!brand) throw new NotFoundException('Brand not found');
    const agentId = (key: string) => {
      const agent = agents.find(({ catalogKey }) => catalogKey === key);
      if (!agent)
        throw new BadRequestException(
          'Required active agent unavailable: ' + key,
        );
      return agent.id;
    };
    const config: MarketWorkflow = {
      kind: 'market',
      brandRevision: brand.revision,
      days: input.days ?? 7,
      limit: input.limit ?? 5,
      ...(input.query ? { query: input.query.slice(0, 200) } : {}),
      ...(input.region ? { region: input.region } : {}),
      timezone: ownerTimezone(),
    };
    const objective =
      'Prepare original, evidence-backed editorial opportunities for ' +
      brand.name +
      (config.query ? ': ' + config.query : '');
    const defaults = { priority: 1, inputRunIds: [] };
    const tasks: PlanTask[] = [
      {
        ...defaults,
        key: 'collect',
        agentId: agentId('research'),
        dependencies: [],
        description: 'Collect and filter approved public sources',
        deliverable: 'Persisted evidence snapshot',
        criteria: 'Report actual refresh, cache and source status',
      },
      {
        ...defaults,
        key: 'research',
        agentId: agentId('research'),
        dependencies: ['collect'],
        description:
          'Synthesize the supplied evidence and identify factual claims, gaps and uncertainty. Use verified source IDs.',
        deliverable: 'Structured findings with source IDs and limitations',
        criteria:
          'Cite only supplied or retrieved evidence IDs. Clearly identify cached information.',
      },
      {
        ...defaults,
        key: 'trend',
        agentId: agentId('trend-analyst'),
        dependencies: ['research'],
        description:
          'Assess relevance, freshness, usefulness, longevity, originality, saturation and risk. Grade signals using the source evidence and brand context.',
        deliverable: 'Ranked opportunity evaluation',
        criteria:
          'Identify weak or irrelevant signals. Describe missing momentum, popularity and engagement evidence as unavailable.',
      },
      {
        ...defaults,
        key: 'strategy',
        agentId: agentId('content-strategist'),
        dependencies: ['trend', 'research'],
        description:
          'Build original editorial recommendations from the accepted research and trend assessments. Use editorialWindow dates in the task data.',
        deliverable:
          'A JSON array of up to ' +
          config.limit +
          ' objects with exactly topic, rationale, audience, platform (telegram, instagram or general), format, angle, evidenceIds, startDate, endDate (YYYY-MM-DD in owner timezone), risks (array of strings), and urgent (boolean).',
        criteria:
          'Cite snapshot IDs. Follow Brand DNA. Use valid next-60-day dates. Avoid repeated published topics unless cited evidence postdates that publication. Provide fewer opportunities when evidence is weak. Return an empty JSON array when no topic is sufficiently supported. Set urgent=true only for genuinely significant, time-sensitive developments. Prefer corroboration from independent reliable sources. Consider important events in Uzbekistan and worldwide, even outside the brand\'s primary topics. Do not mark ordinary announcements, sensational stories, rumors or low-value viral trends as urgent. Urgent is an editorial recommendation, not proof of verification. Urgent opportunities must require owner approval before publication.\n\nSMART MEDIA SELECTION\n\nChoose the media format based on editorial value,\nnot merely because an image can be generated.\n\nUse format="text" for concise Telegram news,\nannouncements and useful text-based content.\n\nUse format="image" for an original brand graphic when it improves comprehension. Use format="source-image" only if cited evidence includes hasMedia=true, the visual adds value and attach a usage-rights review risk. Use format="ai-image" only as a proposed illustration; generation requires a verified no-overage provider and may remain unavailable.\n\nUse format="carousel" for multi-step educational\ncontent and detailed visual explanations.\n\nUse format="video" only when video adds real value.\n\nInstagram requires supported visual media.\n\nAvoid decorative, repetitive and irrelevant images.\nPrefer permitted original source media when available.\nDo not claim unavailable media has been generated.',
      },
    ];
    return { objective, tasks, config };
  }

  async verifyBrand(brandId: string, config: { brandRevision: number }) {
    const brand = await this.db.brandProfile.findUnique({
      where: { id: brandId },
    });
    return brand?.revision === config.brandRevision;
  }

  async collect(brandId: string, config: MarketWorkflow) {
    const report = [{
      source: 'Shared research database',
      status: 'CACHED' as const,
      newItems: 0,
      detail: 'Using previously collected evidence',
    }];
    const ranked = await this.trends.rank(
      brandId,
      config.days,
      config.query,
      config.region,
    );
    const selected = new Map<string, Evidence>();
    for (const item of ranked) {
      for (const evidence of item.evidence.slice(0, 2)) {
        if (selected.size >= 5) break;
        selected.set(evidence.id, {
          ...evidence,
          publishedAt: evidence.publishedAt?.toISOString() ?? null,
          collectedAt: evidence.collectedAt.toISOString(),
          summary: evidence.summary,
          eventDate: evidence.eventDate,
        });
      }
    }
    const brand = await this.db.brandProfile.findUnique({
      where: { id: brandId },
      select: { keywords: true, revision: true },
    });

    if (!brand || brand.revision !== config.brandRevision) {
      throw new Error('Brand revision changed');
    }

    const evidence = [...selected.values()];
    const enriched = await this.intelligence.enrich(evidence, brand.keywords);

    return {
      report,
      evidence: enriched,
      broadSearch: 'UNAVAILABLE',
      timezone: config.timezone,
    };
  }

  async snapshot(workflowId: string) {
    const collected = await this.db.workflowTask.findUnique({
      where: { workflowId_key: { workflowId, key: 'collect' } },
      select: { artifact: true, status: true },
    });
    // Written solely by the deterministic collector.
    const artifact = collected?.artifact as { evidence: Evidence[] } | null;
    return collected?.status === 'COMPLETED' &&
      Array.isArray(artifact?.evidence)
      ? artifact.evidence
      : [];
  }

  async save(
    tx: Prisma.TransactionClient,
    task: { id: string; workflowId: string; brandId: string },
    runId: string,
    output: string,
    config: MarketWorkflow,
    evidence: Evidence[],
  ) {
    const opportunities = parseOpportunities(
      output,
      evidence.map(({ id }) => id),
      config.limit,
      localDay(new Date(), 0, config.timezone),
    );
    const brand = await tx.brandProfile.findUniqueOrThrow({
      where: { id: task.brandId },
    });
    if (brand.revision !== config.brandRevision)
      throw new Error('Brand revision changed');
    const recent = await tx.$queryRaw<{ topic: string; publishedAt: Date }[]>`
      SELECT d.topic, p."publishedAt" FROM "Publication" p JOIN "ContentDraft" d ON d.id = p."draftId"
      LEFT JOIN "MarketBrief" b ON b.id = d."editorialBriefId"
      WHERE (b."brandId" = ${brand.id} OR (d."editorialBriefId" IS NULL AND d.brand = ${brand.name}
        AND (SELECT count(*) FROM "BrandProfile" WHERE name = ${brand.name}) = 1))
      AND p.status = 'PUBLISHED' AND p."publishedAt" >= ${new Date(Date.now() - 30 * 86400000)}
      ORDER BY p."publishedAt" DESC LIMIT 100
    `;
    const known = await tx.contentOpportunity.findMany({
      where: {
        brandId: brand.id,
        createdAt: { gte: new Date(Date.now() - 30 * 86400000) },
      },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const data = opportunities.flatMap((item) => {
      const match = recent.find(
        ({ topic }) => similarity(topic, item.topic) >= 0.75,
      );
      const development =
        match &&
        evidence.find(
          (source) =>
            item.evidenceIds.includes(source.id) &&
            source.publishedAt &&
            Date.parse(source.publishedAt) > +match.publishedAt &&
            similarity(source.title, item.topic) >= 0.25,
        );
      if (
        (match && !development) ||
        known.some(
          ({ topic, evidenceIds }) =>
            similarity(topic, item.topic) >= 0.8 &&
            (!development || evidenceIds.includes(development.id)),
        )
      )
        return [];
      return [
        {
          ...item,
          brandId: brand.id,
          taskId: task.id,
          runId,
          timezone: config.timezone,
          topicKey: fingerprint(item.topic, development ? development.id : ''),
          urgent: item.urgent,
        },
      ];
    });
    return data.length
      ? (await tx.contentOpportunity.createMany({ data, skipDuplicates: true }))
          .count
      : 0;
  }
}
