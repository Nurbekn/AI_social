import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ownerTimezone } from '../atlas-command/owner-intent';
import { BrandResearchDto, brandResearch } from './brand-research';
import { TrendService } from './trend.service';
import { ResearchService } from './research.service';

@Injectable()
export class MarketInsightsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly trends: TrendService,
    private readonly research: ResearchService,
  ) {}

  async updateBrand(id: string, dto: BrandResearchDto) {
    const { expectedRevision, ...patch } = dto;
    const brand = await this.db.brandProfile.findUnique({ where: { id } });
    if (!brand) throw new NotFoundException('Brand not found');
    const fields = { ...brandResearch(brand.researchPriorities), ...patch };
    const trusted = fields.trustedSourceIds ?? [];
    const excluded = fields.excludedSourceIds ?? [];
    if (trusted.some((source) => excluded.includes(source)))
      throw new BadRequestException(
        'A source cannot be both trusted and excluded',
      );
    if (
      (await this.db.researchSource.count({
        where: { id: { in: [...trusted, ...excluded] } },
      })) !==
      trusted.length + excluded.length
    )
      throw new BadRequestException('Source ID not found');
    const changed = await this.db.brandProfile.updateMany({
      where: { id, revision: expectedRevision },
      data: { researchPriorities: fields, revision: { increment: 1 } },
    });
    if (!changed.count) throw new ConflictException('Brand revision changed');
    return this.db.brandProfile.findUniqueOrThrow({ where: { id } });
  }

  async competitors(brandId?: string) {
    const brand = brandId
      ? await this.db.brandProfile.findUniqueOrThrow({ where: { id: brandId } })
      : null;
    const sources = await this.db.researchSource.findMany({
      where: {
        category: 'COMPETITOR',
        enabled: true,
        id: {
          notIn:
            brandResearch(brand?.researchPriorities).excludedSourceIds ?? [],
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const items = await this.db.researchItem.findMany({
      where: { sourceId: { in: sources.map(({ id }) => id) } },
      take: 400,
      orderBy: { collectedAt: 'desc' },
    });
    const start = Date.now() - 30 * 86400000;
    return sources.map((source) => {
      const observed = items.filter(({ sourceId }) => sourceId === source.id);
      const count = observed.filter(
        ({ publishedAt }) =>
          publishedAt && +publishedAt >= start && +publishedAt <= Date.now(),
      ).length;
      const topics = new Map<string, number>();
      for (const item of observed) {
        for (const tag of item.tags)
          topics.set(tag, (topics.get(tag) ?? 0) + 1);
        for (const keyword of brand?.keywords ?? []) {
          if (
            keyword &&
            item.title.toLowerCase().includes(keyword.toLowerCase())
          )
            topics.set(keyword, (topics.get(keyword) ?? 0) + 1);
        }
      }
      return {
        id: source.id,
        name: source.name,
        url: source.url,
        lastSuccessAt: source.lastSuccessAt,
        status: source.status,
        observedItems: observed.length,
        observedLast30Days: count,
        topics: [...topics].sort((a, b) => b[1] - a[1]).slice(0, 10),
        evidence: observed
          .slice(0, 5)
          .map(({ id, url, title, publishedAt, mediaUrls }) => ({
            id,
            url,
            title,
            publishedAt,
            hasMediaReference: !!mediaUrls.length,
          })),
        observedFormats: {
          entriesWithMediaReferences: observed.filter(
            ({ mediaUrls }) => mediaUrls.length,
          ).length,
          entriesWithoutMediaReferences: observed.filter(
            ({ mediaUrls }) => !mediaUrls.length,
          ).length,
        },
        uncoveredBrandTopics:
          observed.length >= 3
            ? (brand?.keywords ?? []).filter(
                (keyword) =>
                  !!keyword.trim() &&
                  !observed.some(({ title, summary }) =>
                    (title + ' ' + summary)
                      .toLowerCase()
                      .includes(keyword.toLowerCase()),
                  ),
              )
            : null,
        followers: null,
        views: null,
        engagement: null,
        limitation:
          'Counts cover accessible retained source entries only. Audience and engagement metrics are unavailable.',
      };
    });
  }

  async audience(brandId: string, days = 7) {
    const brand = await this.db.brandProfile.findUnique({
      where: { id: brandId },
    });
    if (!brand) throw new NotFoundException('Brand not found');
    const since = new Date(Date.now() - days * 86400000);
    const briefs = await this.db.marketBrief.findMany({
      where: { brandId },
      select: { id: true },
    });
    const uniqueName =
      (await this.db.brandProfile.count({ where: { name: brand.name } })) === 1;
    const drafts = await this.db.contentDraft.findMany({
      where: {
        OR: [
          { editorialBriefId: { in: briefs.map(({ id }) => id) } },
          ...(uniqueName
            ? [{ brand: brand.name, editorialBriefId: null }]
            : []),
        ],
      },
      select: { id: true, topic: true, format: true },
      take: 300,
      orderBy: { createdAt: 'desc' },
    });
    const ids = drafts.map(({ id }) => id);
    const [published, metrics, feedback] = await Promise.all([
      this.db.publication.findMany({
        where: {
          draftId: { in: ids },
          status: 'PUBLISHED',
          publishedAt: { gte: since, lte: new Date() },
        },
        orderBy: { publishedAt: 'desc' },
        take: 300,
      }),
      this.db.contentMetric.findMany({
        where: { draftId: { in: ids } },
        distinct: ['draftId', 'platform'],
        orderBy: [{ capturedAt: 'desc' }, { id: 'desc' }],
      }),
      this.db.communitySignal.findMany({
        where: {
          brandId,
          occurredAt: { gte: since },
          category: { in: ['question', 'request', 'feedback'] },
        },
        orderBy: { occurredAt: 'desc' },
        take: 60,
      }),
    ]);
    const snapshot = new Map(
      metrics.map((metric) => [metric.draftId + ':' + metric.platform, metric]),
    );
    const calendar = new Intl.DateTimeFormat('en-GB', {
      timeZone: ownerTimezone(),
      hour: 'numeric',
      hourCycle: 'h23',
    });
    const seen = new Set<string>();
    const segments = new Map<
      string,
      {
        platform: string;
        dimension: string;
        label: string;
        posts: number;
        rateSum: number;
      }
    >();
    let measured = 0;
    for (const post of published) {
      const key = post.draftId + ':' + post.platform;
      if (seen.has(key)) continue;
      seen.add(key);
      const metric = snapshot.get(key);
      const draft = drafts.find(({ id }) => id === post.draftId);
      if (
        !metric?.views ||
        metric.reactions === null ||
        metric.comments === null ||
        metric.shares === null ||
        !draft ||
        !post.publishedAt ||
        metric.capturedAt < post.publishedAt
      )
        continue;
      measured++;
      const dimensions = {
        format: draft.format,
        hour: calendar.format(post.publishedAt) + ':00',
        topic:
          brand.keywords.find(
            (keyword) =>
              keyword &&
              draft.topic.toLowerCase().includes(keyword.toLowerCase()),
          ) ?? draft.topic,
      };
      const rate =
        (100 * (metric.reactions + metric.comments + metric.shares)) /
        metric.views;
      for (const [dimension, label] of Object.entries(dimensions)) {
        const key = JSON.stringify([post.platform, dimension, label]);
        const group = segments.get(key) ?? {
          platform: post.platform,
          dimension,
          label,
          posts: 0,
          rateSum: 0,
        };
        group.posts++;
        group.rateSum += rate;
        segments.set(key, group);
      }
    }
    const comments = new Map<string, number>();
    for (const entry of feedback) {
      const normalized = entry.topic.trim().replace(/\s+/g, ' ');
      if (normalized.length > 240 || /@|https?:|\d{5}/i.test(normalized))
        continue;
      const key = normalized.toLowerCase();
      comments.set(key, (comments.get(key) ?? 0) + 1);
    }
    return {
      brandId,
      days,
      timezone: ownerTimezone(),
      publishedPosts: seen.size,
      postsWithUsableMetrics: measured,
      confidence: measured < 6 ? 'LOW_SAMPLE' : 'OBSERVATIONAL',
      minimumPerSegment: 3,
      segments: [...segments.values()]
        .map(({ rateSum, posts, ...item }) => ({
          ...item,
          posts,
          engagementRate:
            posts >= 3 ? Math.round((rateSum / posts) * 100) / 100 : null,
        }))
        .sort((a, b) => (b.engagementRate ?? -1) - (a.engagementRate ?? -1))
        .slice(0, 20),
      feedback: [...comments]
        .sort(([, left], [, right]) => right - left)
        .slice(0, 10)
        .map(([text, count]) => ({ text, count })),
      limitation:
        'Latest recorded metrics per post and platform. Engagement patterns are observational; missing or small samples are unmeasured. Feedback comes from owner-redacted audience observations.',
    };
  }

  async dashboard(brandId?: string) {
    const [
      brands,
      ranked,
      local,
      sources,
      competitors,
      audience,
      opportunities,
      jobs,
      workflows,
    ] = await Promise.all([
      this.db.brandProfile.findMany({
        select: { id: true, name: true, revision: true },
        orderBy: { name: 'asc' },
        take: 50,
      }),
      this.trends.rank(brandId),
      this.trends.rank(brandId, 14, undefined, 'UZ'),
      this.research.sources(),
      this.competitors(brandId),
      brandId ? this.audience(brandId) : null,
      this.db.contentOpportunity.findMany({
        where: brandId ? { brandId } : {},
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      this.db.scheduledJob.findMany({
        where: { kind: 'research' },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
      this.db.workflowPlan.findMany({
        where: {
          intelligence: { path: ['kind'], equals: 'market' },
          ...(brandId ? { brandId } : {}),
        },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: {
          id: true,
          objective: true,
          tasks: { select: { key: true, status: true, detail: true } },
        },
      }),
    ]);
    const evidence = await this.db.researchItem.findMany({
      where: {
        id: {
          in: [
            ...new Set(opportunities.flatMap(({ evidenceIds }) => evidenceIds)),
          ],
        },
      },
      select: {
        id: true,
        url: true,
        title: true,
        source: true,
        collectedAt: true,
        publishedAt: true,
      },
    });
    return {
      brands,
      ranked,
      local,
      sources,
      competitors,
      audience,
      jobs,
      workflows,
      opportunities: opportunities.map((item) => ({
        ...item,
        evidence: evidence.filter(({ id }) => item.evidenceIds.includes(id)),
      })),
      search: {
        status: 'UNAVAILABLE',
        detail:
          'Broad web search is not configured. Results use stored sources.',
      },
      timezone: ownerTimezone(),
    };
  }
}
