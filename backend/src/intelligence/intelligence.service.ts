import { ownerTimezone } from '../atlas-command/owner-intent';
import { createHash } from 'node:crypto';
import type { WorkflowContext } from '../agent-runtime/agent-context.service';
import {
  Injectable,
  Optional,
  BadRequestException,
  ForbiddenException,
  NotFoundException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { AgentRuntimeService } from '../agent-runtime/agent-runtime.service';
import { MetricsSyncService } from './metrics-sync.service';
import {
  extractTelegramMessageId,
  extractTelegramPublicUsername,
} from './telegram-public-metrics';
import type { RecordMetricDto, CommunityReplyDto } from './intelligence.dto';

@Injectable()
export class IntelligenceService {
  constructor(
    private readonly db: DatabaseService,
    private readonly runtime: AgentRuntimeService,
    @Optional() private readonly metricsSync?: MetricsSyncService,
  ) {}

  async recordMetric(dto: RecordMetricDto) {
    const draft = await this.db.contentDraft.findUnique({
      where: { id: dto.draftId },
    });
    if (!draft) throw new NotFoundException('Draft not found');
    if (draft.platform && draft.platform !== dto.platform)
      throw new ConflictException('Platform mismatch');
    const { publicationId, capturedAt, provenance, ...metrics } = dto;
    const observed = capturedAt ? new Date(capturedAt) : new Date();
    if (
      +observed > Date.now() ||
      (capturedAt && !/(Z|[+-]\d\d:\d\d)$/.test(capturedAt))
    )
      throw new BadRequestException(
        'Capture time must specify an offset and cannot be in the future',
      );
    const publications = await this.db.publication.findMany({
      where: {
        id: publicationId ?? undefined,
        draftId: dto.draftId,
        platform: dto.platform,
        status: 'PUBLISHED',
      },
      take: 2,
    });
    if (
      (publicationId || capturedAt || provenance) &&
      publications.length !== 1
    )
      throw new ConflictException(
        'Specify the confirmed publication for the snapshot',
      );
    const publication = publications.length === 1 ? publications[0] : undefined;
    if (publication?.publishedAt && publication.publishedAt > observed)
      throw new ConflictException('Capture predates publication');
    if (
      !Object.entries(metrics).some(
        ([field, value]) =>
          !['draftId', 'platform'].includes(field) && typeof value === 'number',
      )
    )
      throw new BadRequestException('At least one measured value is required');
    const key = createHash('sha256')
      .update(
        JSON.stringify([
          dto.draftId,
          dto.platform,
          publication?.id,
          capturedAt ? observed.toISOString() : null,
          capturedAt ? null : Object.entries(metrics).sort(),
        ]),
      )
      .digest('hex');
    const snapshot = await this.db.contentMetric.upsert({
      where: { snapshotKey: key },
      update: {},
      create: {
        ...metrics,
        publicationId: publication?.id,
        capturedAt: observed,
        provenance,
        source: 'manual',
        snapshotKey: key,
      },
    });
    if (
      Object.entries(metrics).some(
        ([field, value]) =>
          (snapshot[field as keyof typeof snapshot] ?? null) !==
          (value ?? null),
      )
    )
      throw new ConflictException(
        'Snapshot already exists with different measurements',
      );
    return snapshot;
  }

  async growthReport() {
    const snapshots = await this.db.contentMetric.findMany({
      orderBy: [{ capturedAt: 'desc' }, { id: 'desc' }],
      take: 200,
    });
    const latest = new Map<string, (typeof snapshots)[number]>();
    for (const metric of snapshots) {
      const key =
        metric.publicationId ?? `${metric.draftId}:${metric.platform}`;
      if (!latest.has(key)) latest.set(key, metric);
    }
    return [...latest.values()]
      .map((metric) => {
        const { reactions, comments, shares } = metric;
        const interactions =
          reactions === null || comments === null || shares === null
            ? null
            : reactions + comments + shares;
        return {
          ...metric,
          interactions,
          engagementRate:
            (metric.views ?? 0) > 0 && interactions !== null
              ? (interactions / metric.views!) * 100
              : null,
        };
      })
      .sort((a, b) => (b.engagementRate ?? -1) - (a.engagementRate ?? -1));
  }

  async publicationReport(
    period: 7 | 30 | 90,
    filters: {
      brandId?: string;
      platform?: string;
      topic?: string;
      format?: string;
    } = {},
  ) {
    const since = new Date(Date.now() - period * 86400000);
    const rawPosts = await this.db.$queryRaw<
      Array<{
        id: string;
        draftId: string;
        title: string;
        format: string;
        platform: string;
        targetId: string;
        externalId: string | null;
        sourceUrls: string[] | null;
        publishedAt: Date;
        metricId: string | null;
        source: string | null;
        capturedAt: Date | null;
        views: number | null;
        reactions: number | null;
        comments: number | null;
        shares: number | null;
      }>
    >`
      SELECT p.id, p."draftId", d.topic AS title, d.format, p.platform, p."targetId", p."externalId", d."sourceUrls", p."publishedAt",
        m.id AS "metricId", m.source, m."capturedAt", m.views, m.reactions, m.comments,
        m.shares, m.reach, m.saves, m."videoViews", m."watchSeconds", m."retentionPercent", m."profileInteractions"
      FROM "Publication" p JOIN "ContentDraft" d ON d.id = p."draftId"
      LEFT JOIN "AgentRun" r ON r.id = d."copyRunId"
      LEFT JOIN "BrandProfile" bp ON bp.id = ${filters.brandId ?? null}
      LEFT JOIN LATERAL (
        SELECT * FROM "ContentMetric" m
        WHERE m."draftId" = p."draftId" AND m.platform = p.platform AND m."capturedAt" >= p."publishedAt" AND (
          m."publicationId" = p.id OR (m."publicationId" IS NULL AND NOT EXISTS (
            SELECT 1 FROM "Publication" other WHERE other."draftId" = p."draftId"
              AND other.platform = p.platform AND other.status = 'PUBLISHED' AND other.id <> p.id)))
        ORDER BY m."capturedAt" DESC, m.id DESC LIMIT 1
      ) m ON true
      WHERE p.status = 'PUBLISHED' AND p."publishedAt" >= ${since}
        AND (${filters.brandId ?? null}::text IS NULL OR r."brandId" = ${filters.brandId ?? null} OR (r."brandId" IS NULL AND bp.id IS NOT NULL AND lower(d.brand) = lower(bp.name)))
        AND (${filters.platform ?? null}::text IS NULL OR p.platform = ${filters.platform ?? null})
        AND (${filters.topic ?? null}::text IS NULL OR strpos(lower(d.topic), lower(${filters.topic ?? ''})) > 0)
        AND (${filters.format ?? null}::text IS NULL OR lower(d.format) = lower(${filters.format ?? ''}))
      ORDER BY p."publishedAt" DESC LIMIT 200
    `;
    const cachedTgUsername = this.metricsSync?.getTelegramUsername() ?? null;
    const posts = rawPosts.map((row) => {
      let liveUrl: string | null = null;
      if (row.platform === 'instagram') {
        const urls = Array.isArray(row.sourceUrls) ? row.sourceUrls : [];
        liveUrl =
          urls.find((u) => typeof u === 'string' && /^https:\/\/(?:www\.)?instagram\.com\//i.test(u)) ??
          null;
      } else if (row.platform === 'telegram') {
        const username = extractTelegramPublicUsername(row.targetId) ?? cachedTgUsername;
        const msgId = extractTelegramMessageId(row.externalId);
        if (username && msgId) {
          liveUrl = `https://t.me/${username}/${msgId}`;
        }
      }
      return { ...row, liveUrl };
    });
    const { brandId, platform } = filters;
    const [experiments, audience, strategies] = await Promise.all([
      this.db.growthExperiment.findMany({
        where: { brandId, platform },
        orderBy: { createdAt: 'desc' },
        take: 30,
      }),
      this.db.audienceSnapshot.findMany({
        where: { brandId, platform, capturedAt: { gte: since } },
        orderBy: { capturedAt: 'desc' },
        take: 200,
      }),
      this.db.growthStrategy.findMany({
        where: { brandId },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ]);
    const groups = new Map<
      string,
      {
        platform: string;
        source: string;
        ageDay: number;
        dimension: string;
        label: string;
        sample: number;
        total: number;
        evidenceIds: string[];
      }
    >();
    const hour = new Intl.DateTimeFormat('en-GB', {
      timeZone: ownerTimezone(),
      hour: '2-digit',
      hourCycle: 'h23',
    });
    for (const post of posts) {
      if (
        !post.metricId ||
        !post.capturedAt ||
        !post.source ||
        !post.views ||
        post.reactions === null ||
        post.comments === null ||
        post.shares === null
      )
        continue;
      const ageDay = Math.floor(
        (+post.capturedAt - +post.publishedAt) / 86400000,
      );
      if (ageDay < 0) continue;
      for (const [dimension, label] of Object.entries({
        topic: post.title,
        format: post.format,
        hour: hour.format(post.publishedAt) + ':00',
      })) {
        const key = JSON.stringify([
          post.platform,
          post.source,
          ageDay,
          dimension,
          label,
        ]);
        const cohort = groups.get(key) ?? {
          platform: post.platform,
          source: post.source,
          ageDay,
          dimension,
          label,
          sample: 0,
          total: 0,
          evidenceIds: [],
        };
        cohort.sample++;
        cohort.total +=
          (100 * (post.reactions + post.comments + post.shares)) / post.views;
        cohort.evidenceIds.push(post.metricId);
        groups.set(key, cohort);
      }
    }
    const cohorts = [...groups.values()]
      .filter(({ sample }) => sample >= 3)
      .map(({ total, ...cohort }) => ({
        ...cohort,
        interactionsPer100Views: total / cohort.sample,
      }))
      .sort((a, b) => b.sample - a.sample)
      .slice(0, 30);
    return {
      period,
      posts,
      experiments,
      audience,
      strategies,
      cohorts,
      timezone: ownerTimezone(),
      freshness: !posts.some((post) => post.metricId)
        ? 'missing'
        : posts.some(
              (post) =>
                post.capturedAt && +post.capturedAt > Date.now() - 7 * 86400000,
            )
          ? 'recent'
          : 'stale',
      measuredPosts: posts.filter((post) => post.metricId).length,
      lastSyncedAt: this.metricsSync?.getStatus().lastSyncedAt ?? null,
    };
  }

  async analyzeGrowth(requestId: string, brandId?: string) {
    const brands = await this.db.brandProfile.findMany({
      where: { id: brandId },
      select: { id: true, language: true },
      take: 2,
    });
    if (brands.length !== 1)
      throw new BadRequestException('Select one existing brand');
    const brand = brands[0];
    const report = await this.publicationReport(30, { brandId: brand.id });
    if (report.measuredPosts < 3)
      return { status: 'INSUFFICIENT_DATA', report };
    const evidence = report.posts
      .flatMap((post) =>
        post.metricId
          ? [
              {
                id: `metric:${post.metricId}`,
                content: JSON.stringify({
                  platform: post.platform,
                  publishedAt: post.publishedAt,
                  capturedAt: post.capturedAt,
                  source: post.source,
                  views: post.views,
                  reactions: post.reactions,
                  comments: post.comments,
                  shares: post.shares,
                }),
              },
            ]
          : [],
      )
      .slice(0, 12);
    return this.runAgent(
      'growth-analyst',
      requestId,
      `Interpret this brand’s recorded publication metrics in ${brand.language === 'uz' ? 'Uzbek' : 'English'}. Compare equivalent observations, cite evidence IDs, explain uncertainty and propose a measurable experiment. Treat missing metrics as unknown.`,
      { evidence },
      brand.id,
    );
  }

  async communityReply(dto: CommunityReplyDto) {
    const policy = await this.db.communityPolicy.findUnique({
      where: { brandId: dto.brandId },
    });
    if (!policy || policy.mode === 'disabled')
      throw new ForbiddenException('Community suggestions are disabled');
    const signal = dto.signalId
      ? await this.db.communitySignal.findFirst({
          where: {
            id: dto.signalId,
            brandId: dto.brandId,
            platform: dto.platform,
          },
        })
      : null;
    if (dto.signalId && !signal)
      throw new NotFoundException('Community signal unavailable');
    if (signal?.source === 'community-agent') {
      throw new BadRequestException(
        'Aggregated audience signals cannot be used as reply requests',
      );
    }
    if (signal) {
      const existing = await this.db.communityReply.findFirst({
        where: { signalId: signal.id },
        orderBy: { createdAt: 'desc' },
      });
      if (existing) return existing;
    }
    const brand = await this.db.brandProfile.findUniqueOrThrow({
      where: { id: dto.brandId },
    });
    const publication = signal?.publicationId
      ? await this.db.publication.findUnique({
          where: { id: signal.publicationId },
          select: { draftId: true, draftRevision: true },
        })
      : null;
    const draft = publication
      ? await this.db.contentDraft.findUnique({
          where: { id: publication.draftId },
          select: { revision: true, text: true },
        })
      : null;
    const result = await this.runAgent(
      'community-manager',
      dto.requestId,
      `Write a proposed public reply for ${dto.platform} using the audience language or ${brand.language === 'uz' ? 'Uzbek' : 'English'} when unclear. Escalate serious complaints for owner review. Do not promise an action or claim the reply was sent.`,
      {
        evidence: [
          {
            id: signal ? 'feedback:' + signal.id : 'owner-feedback',
            content: signal?.summary ?? dto.comment,
          },
          ...(draft && draft.revision === publication?.draftRevision
            ? [
                {
                  id: 'publication:' + signal!.publicationId,
                  content: draft.text.slice(0, 600),
                },
              ]
            : []),
        ],
      },
      dto.brandId,
    );
    return this.db.communityReply.upsert({
      where: { agentRunId: result.id },
      update: {},
      create: {
        brandId: dto.brandId,
        platform: dto.platform,
        signalId: signal?.id,
        comment:
          'Owner-supplied feedback; raw text omitted from proposal record.',
        reply: result.output!,
        agentRunId: result.id,
      },
    });
  }

  private async runAgent(
    catalogKey: string,
    requestId: string,
    task: string,
    workflow: WorkflowContext,
    brandId?: string,
  ) {
    const agent = await this.db.agent.findUnique({ where: { catalogKey } });
    if (!agent) throw new NotFoundException('Agent not found');
    const result = await this.runtime.run(
      {
        agentId: agent.id,
        requestId,
        task,
        brandId,
      },
      workflow,
    );
    if (result.status !== 'COMPLETED' || !result.output)
      throw new ServiceUnavailableException(
        `Agent ${catalogKey}: ${result.status}`,
      );
    return result;
  }
}
