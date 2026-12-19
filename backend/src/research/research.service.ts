import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { ResearchSource } from '../generated/prisma/client';
import { PublicFetchService } from './public-fetch.service';
import { publicUrl } from './public-url';
import { RESEARCH_SOURCES } from './research.sources';
import {
  adapters,
  article,
  eventDate,
  fingerprint,
  similarity,
} from './source-adapters';
import type { CollectedArticle } from './source-adapters';
import type { EventDto, SourceDto, SourceSettingsDto } from './source.dto';

type CollectionResult = {
  source: string;
  status: 'COMPLETED' | 'FAILED' | 'CACHED' | 'DEFERRED';
  newItems: number;
  detail?: string;
};

@Injectable()
export class ResearchService {
  constructor(
    private readonly db: DatabaseService,
    private readonly transport: PublicFetchService,
  ) {}

  async collectScheduled(): Promise<CollectionResult[]> {
    const now = new Date();
    const policy = await this.db.automationPolicy.findUnique({
      where: { id: 'owner' },
    });

    if (
      !policy?.setupCompleted ||
      policy.officePaused ||
      policy.emergencyStop ||
      !policy.nextResearchAt ||
      policy.nextResearchAt > now ||
      process.env.ENABLE_LOCAL_SCHEDULER !== 'true'
    ) {
      return [{
        source: 'Research scheduler',
        status: 'DEFERRED',
        newItems: 0,
        detail: 'Outside the configured research window',
      }];
    }

    const next = new Date(
      now.getTime() + policy.researchIntervalHours * 3600000,
    );

    const claimed = await this.db.automationPolicy.updateMany({
      where: {
        id: 'owner',
        setupCompleted: true,
        emergencyStop: false,
        officePaused: false,
        nextResearchAt: policy.nextResearchAt,
        researchIntervalHours: policy.researchIntervalHours,
      },
      data: {
        nextResearchAt: next,
      },
    });

    if (claimed.count !== 1) {
      return [{
        source: 'Research scheduler',
        status: 'DEFERRED',
        newItems: 0,
        detail: 'Research window already claimed',
      }];
    }

    return this.collect();
  }

  async ensureDefaultSources() {
    if (!this.db?.researchSource?.upsert) return;
    const now = new Date();
    for (const source of RESEARCH_SOURCES) {
      try {
        const parsed = publicUrl(source.url, true);
        await this.db.researchSource.upsert({
          where: { url: parsed.href },
          update: {},
          create: {
            name: source.name,
            url: parsed.href,
            hostname: parsed.hostname,
            adapter: source.adapter,
            category: source.category,
            enabled: true,
            status: 'VALIDATED',
            validatedAt: now,
          },
        });
      } catch {
        /* ignore individual seed failure */
      }
    }
  }

  async sources() {
    await this.ensureDefaultSources();
    return this.db.researchSource.findMany({
      orderBy: [{ enabled: 'desc' }, { createdAt: 'desc' }],
      take: 100,
    });
  }

  async propose(dto: SourceDto) {
    const url = this.sourceUrl(dto);
    const existing = await this.db.researchSource.findUnique({
      where: { url: url.href },
    });
    if (existing) {
      if (
        existing.category !== dto.category ||
        existing.adapter !== dto.adapter
      )
        throw new ConflictException(
          'This URL is already configured with a different category or adapter',
        );
      return existing;
    }
    return this.db.researchSource.upsert({
      where: { url: url.href },
      update: {},
      create: {
        ...dto,
        url: url.href,
        hostname: url.hostname,
        name: dto.name.trim(),
      },
    });
  }

  async updateSettings(id: string, dto: SourceSettingsDto) {
    const changed = await this.db.researchSource.updateMany({
      where: {
        id,
        OR: [{ leaseExpiresAt: null }, { leaseExpiresAt: { lte: new Date() } }],
      },
      data: { ...dto, ...(dto.freshnessHours ? { nextAttemptAt: null } : {}) },
    });
    if (!changed.count)
      throw new ConflictException(
        'Source unavailable or collection in progress',
      );
    return this.db.researchSource.findUniqueOrThrow({ where: { id } });
  }

  private sourceUrl(dto: SourceDto) {
    try {
      const url = publicUrl(dto.url, true);
      if (dto.adapter !== 'GITHUB_RELEASES') return url;
      if (
        url.hostname !== 'github.com' ||
        url.search ||
        !/^\/[a-z0-9_.-]+\/[a-z0-9_.-]+\/?$/i.test(url.pathname)
      )
        throw new Error('Expected a GitHub repository URL');
      return publicUrl(
        url.origin + url.pathname.replace(/\/$/, '') + '/releases.atom',
      );
    } catch {
      throw new BadRequestException(
        'Supply a valid public HTTPS URL for the selected adapter',
      );
    }
  }

  async validate(id: string) {
    const source = await this.db.researchSource.findUnique({ where: { id } });
    if (!source) throw new NotFoundException('Source not found');
    const record = await this.collectOne(source, true);
    return {
      ...record,
      sourceRecord: await this.db.researchSource.findUniqueOrThrow({
        where: { id },
      }),
    };
  }

  async setEnabled(id: string, enabled: boolean) {
    const changed = await this.db.researchSource.updateMany({
      where: { id, ...(enabled ? { validatedAt: { not: null } } : {}) },
      data: {
        enabled,
        ...(enabled
          ? {}
          : { nextAttemptAt: null, leaseToken: null, leaseExpiresAt: null }),
      },
    });
    if (!changed.count)
      throw new ConflictException(
        'Source needs successful validation before enabling',
      );
    return this.db.researchSource.findUniqueOrThrow({ where: { id } });
  }

  async addEvent(dto: EventDto) {
    if (!eventDate(dto.date))
      throw new BadRequestException('Invalid local event date');
    let record: CollectedArticle;
    try {
      record = article(dto.url, dto.title, dto.summary);
    } catch {
      throw new BadRequestException('Public HTTPS evidence URL required');
    }
    const url = publicUrl(record.canonicalUrl);
    // One official page can document multiple events.
    const eventUrl =
      url.href +
      '#event-' +
      dto.date +
      '-' +
      fingerprint(dto.title, '').slice(0, 10);
    return this.db.researchItem.upsert({
      where: { url: eventUrl },
      update: {},
      create: {
        url: eventUrl,
        originalUrl: record.originalUrl,
        source: url.hostname,
        title: record.title,
        summary: record.summary,
        language: dto.language,
        region: dto.region,
        eventDate: dto.date,
        tags: ['calendar'],
        fingerprint: fingerprint(record.title, dto.date),
        retrieval: 'OWNER_REFERENCE',
        provenance: { adapter: 'OWNER_CALENDAR', referenceUrl: url.href },
      },
    });
  }

  async collect(
    sourceId?: string,
    region?: string,
  ): Promise<CollectionResult[]> {
    if (!sourceId) await this.ensureDefaultSources();
    const now = new Date();
    const sources = await this.db.researchSource.findMany({
      where: sourceId
        ? { id: sourceId, enabled: true }
        : { enabled: true, region },
      orderBy: [
        { lastAttemptAt: { sort: 'asc', nulls: 'first' } },
        { id: 'asc' },
      ],
      take: 12,
    });
    if (!sources.length)
      return [
        {
          source: sourceId ?? 'Research sources',
          status: 'DEFERRED',
          newItems: 0,
          detail: 'No enabled sources',
        },
      ];
    // Sequential bounded collection avoids opening bursts of network connections.
    const report: CollectionResult[] = [];
    for (const source of sources) {
      if (source.nextAttemptAt && source.nextAttemptAt > now) {
        report.push({
          source: source.name,
          status:
            source.lastSuccessAt && source.status !== 'FAILED'
              ? 'CACHED'
              : 'DEFERRED',
          newItems: 0,
          detail: 'Source freshness window or cooldown',
        });
        continue;
      }
      report.push(await this.collectOne(source));
    }
    return report;
  }

  private async collectOne(
    source: ResearchSource,
    validating = false,
  ): Promise<CollectionResult> {
    const now = new Date();
    const token = randomUUID();
    const claimed = await this.db.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(723012658)`;
      if (
        (await tx.researchSource.count({
          where: { leaseExpiresAt: { gt: now } },
        })) >= 4
      )
        return false;
      const recent = await tx.researchSource.count({
        where: {
          hostname: source.hostname,
          lastAttemptAt: { gt: new Date(+now - 60_000) },
        },
      });
      if (recent) return false;
      const result = await tx.researchSource.updateMany({
        where: {
          id: source.id,
          ...(validating ? {} : { enabled: true }),
          AND: [
            {
              OR: [{ leaseExpiresAt: null }, { leaseExpiresAt: { lte: now } }],
            },
            { OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }] },
          ],
        },
        data: {
          lastAttemptAt: now,
          status: 'RUNNING',
          leaseToken: token,
          leaseExpiresAt: new Date(+now + 120_000),
        },
      });
      return result.count === 1;
    });
    if (!claimed)
      return {
        source: source.name,
        status: 'DEFERRED',
        newItems: 0,
        detail: 'Source lease or host rate limit',
      };
    try {
      const adapter = adapters[source.adapter as keyof typeof adapters];
      if (!adapter) throw new Error('Source adapter unavailable');
      const headers: Record<string, string> = {};
      if (!validating && source.etag) headers['If-None-Match'] = source.etag;
      if (!validating && source.lastModified)
        headers['If-Modified-Since'] = source.lastModified;
      const response = await this.transport.read(source.url, headers);
      if (validating && response.status !== 200)
        throw new Error('A full response is required for validation');
      const records =
        response.status === 200
          ? await adapter.parse(response, source.url)
          : [];
      const newItems = await this.db.$transaction(
        async (tx) => {
          // Serialize identity/cluster updates across overlapping feeds only during persistence.
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(723012655)`;
          const update = await tx.researchSource.updateMany({
            where: { id: source.id, leaseToken: token },
            data: {
              status:
                validating && !source.enabled
                  ? 'VALIDATED'
                  : response.status === 304
                    ? 'CACHED'
                    : 'COMPLETED',
              validatedAt: new Date(),
              lastSuccessAt: new Date(),
              nextAttemptAt: validating
                ? null
                : new Date(Date.now() + source.freshnessHours * 3600000),
              failures: 0,
              error: null,
              leaseToken: null,
              leaseExpiresAt: null,
              etag:
                response.etag?.slice(0, 500) ??
                (response.status === 304 ? undefined : null),
              lastModified:
                response.lastModified?.slice(0, 150) ??
                (response.status === 304 ? undefined : null),
            },
          });
          if (!update.count) return null;
          // An unapproved source is only validated. The scheduler can collect after owner enablement.
          if (validating && !source.enabled) return 0;
          const neighbors = await tx.researchItem.findMany({
            where: {
              collectedAt: { gte: new Date(Date.now() - 14 * 86400000) },
              eventDate: null,
            },
            orderBy: { collectedAt: 'desc' },
            take: 200,
            select: {
              id: true,
              title: true,
              fingerprint: true,
              clusterKey: true,
              canonicalUrl: true,
            },
          });
          let inserted = 0;
          for (const record of records) {
            const hash = fingerprint(record.title, record.summary);
            const exact = await tx.researchItem.findFirst({
              where: {
                OR: [
                  { canonicalUrl: record.canonicalUrl },
                  { url: record.canonicalUrl },
                ],
              },
            });
            if (exact) {
              const prior =
                exact.provenance &&
                typeof exact.provenance === 'object' &&
                !Array.isArray(exact.provenance)
                  ? exact.provenance
                  : {};
              const sightings = Array.isArray(prior.sightings)
                ? prior.sightings
                : [];
              const observed = sightings.some(
                (item) =>
                  item &&
                  typeof item === 'object' &&
                  !Array.isArray(item) &&
                  item.sourceId === source.id,
              );
              const primary = exact.sourceId === source.id;
              await tx.researchItem.update({
                where: { id: exact.id },
                data: {
                  ...(primary && exact.fingerprint !== hash
                    ? {
                        title: record.title,
                        summary: record.summary,
                        publishedAt: record.publishedAt,
                        mediaUrls: record.mediaUrls,
                        fingerprint: hash,
                      }
                    : {}),
                  provenance: {
                    ...prior,
                    retrievedAt: now.toISOString(),
                    ...(!primary && !observed
                      ? {
                          sightings: [
                            ...sightings.slice(-7),
                            {
                              sourceId: source.id,
                              sourceUrl: source.url,
                              discoveredAt: now.toISOString(),
                            },
                          ],
                        }
                      : {}),
                  },
                },
              });
              continue;
            }
            const duplicate = neighbors.find(
              (item) =>
                item.fingerprint === hash ||
                similarity(item.title, record.title) >= 0.85,
            );
            const related =
              duplicate ??
              neighbors.find(
                (item) => similarity(item.title, record.title) >= 0.55,
              );
            const clusterKey = related?.clusterKey ?? related?.id ?? hash;
            const created = await tx.researchItem.create({
              data: {
                ...record,
                url: record.canonicalUrl,
                sourceId: source.id,
                source: source.name,
                fingerprint: hash,
                clusterKey,
                language: source.language,
                region: source.region,
                tags: source.tags,
                retrieval: 'COLLECTED',
                provenance: {
                  adapter: source.adapter,
                  feedUrl: source.url,
                  retrievedAt: now.toISOString(),
                  duplicateOf: duplicate?.id ?? null,
                },
              },
            });
            neighbors.unshift(created);
            inserted++;
          }
          return inserted;
        },
        { timeout: 15000 },
      );
      if (newItems === null)
        return {
          source: source.name,
          status: 'DEFERRED',
          newItems: 0,
          detail: 'Source changed during retrieval',
        };
      return {
        source: source.name,
        status: response.status === 304 ? 'CACHED' : 'COMPLETED',
        newItems,
      };
    } catch {
      const cooldownMs =
        Math.min(24 * 60, 15 * 2 ** Math.min(source.failures, 7)) * 60000;
      await this.db.researchSource.updateMany({
        where: { id: source.id, leaseToken: token },
        data: {
          status: 'FAILED',
          failures: { increment: 1 },
          nextAttemptAt: new Date(Date.now() + cooldownMs),
          error: 'Public retrieval or adapter validation failed',
          leaseToken: null,
          leaseExpiresAt: null,
        },
      });
      return {
        source: source.name,
        status: 'FAILED',
        newItems: 0,
        detail: 'Public retrieval or adapter validation failed',
      };
    }
  }

  list() {
    return this.db.researchItem.findMany({
      orderBy: { collectedAt: 'desc' },
      take: 100,
    });
  }
}
