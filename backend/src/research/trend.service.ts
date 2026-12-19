import { Injectable, NotFoundException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { localDay } from '../atlas-command/owner-intent';
import { brandResearch } from './brand-research';
import { words } from './source-adapters';

@Injectable()
export class TrendService {
  constructor(private readonly db: DatabaseService) {}

  async rank(brandId?: string, days = 7, query?: string, region?: string) {
    const brand = brandId
      ? await this.db.brandProfile.findUnique({ where: { id: brandId } })
      : null;
    if (brandId && !brand) throw new NotFoundException('Brand not found');
    const criteria = brandResearch(brand?.researchPriorities);
    const now = new Date();
    const today = localDay(now);
    const [items, sources] = await Promise.all([
      this.db.researchItem.findMany({
        where: {
          ...(region ? { region } : {}),
          OR: [
            {
              publishedAt: { gte: new Date(+now - days * 86400000), lte: now },
            },
            { eventDate: { gte: today, lte: localDay(now, 45) } },
            {
              publishedAt: null,
              eventDate: null,
              collectedAt: { gte: new Date(+now - days * 86400000) },
            },
            { tags: { has: 'evergreen' } },
          ],
          AND: criteria.excludedSourceIds?.length
            ? [
                {
                  OR: [
                    { sourceId: null },
                    { sourceId: { notIn: criteria.excludedSourceIds } },
                  ],
                },
              ]
            : undefined,
        },
        orderBy: { collectedAt: 'desc' },
        take: 250,
      }),
      this.db.researchSource.findMany({ take: 250 }),
    ]);
    const byId = new Map(sources.map((source) => [source.id, source]));
    const topical = [...(brand?.keywords ?? []), ...(criteria.priorities ?? [])]
      .map((value) => value.toLowerCase())
      .filter(Boolean);
    const audienceWords = words(brand?.audience ?? '');
    const grouped = new Map<string, typeof items>();
    for (const item of items) {
      const key = item.clusterKey ?? item.id;
      grouped.set(key, [...(grouped.get(key) ?? []), item]);
    }
    return [...grouped.values()]
      .flatMap((group) => {
        const item = group[0];
        const text = (
          item.title +
          ' ' +
          item.summary +
          ' ' +
          item.tags.join(' ')
        ).toLowerCase();
        const tokens = words(text);
        if (query && ![...words(query)].some((word) => tokens.has(word)))
          return [];
        const matchedKeywords = topical.filter((keyword) => {
          const terms = words(keyword);
          return terms.size > 0 && [...terms].every((word) => tokens.has(word));
        });
        const audienceMatches = [...audienceWords].filter(
          (word) => word.length > 3 && tokens.has(word),
        );
        const source = item.sourceId ? byId.get(item.sourceId) : undefined;
        const meaningful = item.eventDate !== null;
        const evergreen =
          source?.category === 'EVERGREEN' || item.tags.includes('evergreen');
        const ageDays = item.publishedAt
          ? (+now - +item.publishedAt) / 86400000
          : null;
        const freshness =
          ageDays !== null
            ? Math.max(0, Math.round(20 * (1 - ageDays / days)))
            : meaningful
              ? 10
              : 0;
        const relevance = Math.min(35, matchedKeywords.length * 10);
        const audience = Math.min(12, audienceMatches.length * 4);
        const geography =
          criteria.region && item.region === criteria.region ? 8 : 0;
        const practical =
          /\b(guide|tutorial|release|documentation|course|training|qo‘llanma|ta’lim|kurs)\b/i.test(
            text,
          )
            ? 10
            : 0;
        const sourceQuality = criteria.trustedSourceIds?.includes(
          source?.id ?? '',
        )
          ? 15
          : source?.adapter === 'GITHUB_RELEASES'
            ? 10
            : 0;
        const coverage = new Set(
          group.map(({ sourceId, source: name }) => sourceId ?? name),
        ).size;
        const sensational =
          /\b(shocking|you won.t believe|clickbait|sensatsiya)\b/i.test(text);
        if (sensational) return [];

        const requiresEditorialReview = Boolean(
          brand && !relevance && !audience && !geography,
        );
        const category = evergreen
          ? 'EVERGREEN'
          : meaningful
            ? 'EVENT'
            : ageDays !== null && ageDays <= 2 && coverage > 1
              ? 'EMERGING'
              : ageDays !== null && coverage > 1
                ? 'ESTABLISHED'
                : 'WEAK_SIGNAL';
        const provenance = item.provenance;
        const retrievedAt =
          provenance &&
          typeof provenance === 'object' &&
          !Array.isArray(provenance) &&
          typeof provenance.retrievedAt === 'string'
            ? Date.parse(provenance.retrievedAt)
            : +item.collectedAt;
        const breakdown = {
          freshness,
          relevance,
          audience,
          geography,
          practical,
          sourceQuality,
        };
        return [
          {
            ...item,
            category,
            score: Object.values(breakdown).reduce(
              (sum, value) => sum + value,
              0,
            ),
            breakdown,
            matchedKeywords,
            requiresEditorialReview,
            audienceMatches,
            sourceCount: coverage,
            momentum: null,
            saturation: null,
            originality: null,
            reputationalRisk: null,
            longevity: evergreen
              ? 'EVERGREEN_SOURCE'
              : meaningful
                ? 'EVENT_WINDOW'
                : null,
            stale:
              retrievedAt + (source?.freshnessHours ?? 24) * 3600000 < +now,
            evidence: group
              .slice(0, 5)
              .map(
                ({
                  id,
                  url,
                  canonicalUrl,
                  title,
                  summary,
                  eventDate,
                  publishedAt,
                  collectedAt,
                  source,
                  mediaUrls,
                }) => ({
                  id,
                  url: canonicalUrl ?? url.split('#')[0],
                  title,
                  summary: summary.slice(0, 300),
                  eventDate,
                  publishedAt,
                  collectedAt,
                  source,
                  hasMedia: mediaUrls.length > 0,
                }),
              ),
          },
        ];
      })
      .sort((a, b) => b.score - a.score || +b.collectedAt - +a.collectedAt)
      .slice(0, 24);
  }
}
