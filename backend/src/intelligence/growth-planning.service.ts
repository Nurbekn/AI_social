import { InstagramService } from '../publishing/instagram.service';
import { createHash } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { TelegramService } from '../publishing/telegram.service';
import { DatabaseService } from '../database/database.service';
import { localDay, ownerTimezone } from '../atlas-command/owner-intent';
import { IntelligenceService } from './intelligence.service';
import type {
  AssignExperimentDto,
  AudienceSnapshotDto,
  CommunitySignalDto,
  ExperimentActionDto,
  ExperimentDto,
} from './intelligence.dto';
import { experimentMetrics } from './intelligence.dto';

@Injectable()
export class GrowthPlanningService {
  constructor(
    private readonly db: DatabaseService,
    private readonly intelligence: IntelligenceService,
    private readonly telegram: TelegramService,
    private readonly instagram: InstagramService,
  ) {}

  async brand(id: string) {
    const brand = await this.db.brandProfile.findUnique({ where: { id } });
    if (!brand) throw new NotFoundException('Brand unavailable');
    return brand;
  }

  private observed(value: string) {
    const date = new Date(value);
    if (
      !/(Z|[+-]\d\d:\d\d)$/.test(value) ||
      !Number.isFinite(+date) ||
      date > new Date()
    )
      throw new BadRequestException(
        'Use an observed timestamp with timezone offset',
      );
    return date;
  }

  async collectTelegram(brandId: string) {
    if (
      process.env.ENABLE_TELEGRAM_AUDIENCE_METRICS !== 'true' ||
      process.env.TELEGRAM_ANALYTICS_BRAND_ID !== brandId
    )
      throw new ForbiddenException(
        'Telegram analytics disabled for this brand',
      );
    await this.brand(brandId);
    const account = await this.telegram.getTarget();
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(723012670)::text`;
        const recent = await tx.audienceSnapshot.findFirst({
          where: {
            brandId,
            account,
            source: 'telegram-bot',
            capturedAt: { gte: new Date(Date.now() - 6 * 3600000) },
          },
          orderBy: { capturedAt: 'desc' },
        });
        if (recent) return recent;
        const followers = await this.telegram.memberCount(account);
        return tx.audienceSnapshot.create({
          data: {
            brandId,
            account,
            platform: 'telegram',
            source: 'telegram-bot',
            followers,
            provenance: 'Bot API getChatMemberCount',
            capturedAt: new Date(),
          },
        });
      },
      { timeout: 35000 },
    );
  }

  async collectInstagram(brandId: string, publicationId: string) {
    if (
      process.env.ENABLE_ZERNIO_POST_ANALYTICS !== 'true' ||
      process.env.ZERNIO_ANALYTICS_BRAND_ID !== brandId
    )
      throw new ForbiddenException(
        'Instagram analytics disabled for this brand',
      );
    const publication = await this.publication(
      publicationId,
      brandId,
      'instagram',
    );
    const post = await this.db.publication.findUniqueOrThrow({
      where: { id: publication.id },
    });
    if (post.targetId !== await this.instagram.getTarget() || !post.externalId)
      throw new ConflictException(
        'Publication has no verified configured Instagram destination',
      );
    return this.db.$transaction(
      async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(723012671, hashtext(${post.id}))::text`;
        const recent = await tx.contentMetric.findFirst({
          where: {
            publicationId: post.id,
            source: 'zernio-instagram',
            collectedAt: { gte: new Date(Date.now() - 6 * 3600000) },
          },
          orderBy: { capturedAt: 'desc' },
        });
        if (recent) return recent;
        const raw = await this.instagram.postAnalytics(
          post.externalId!,
          post.targetId,
        );
        const observed =
          typeof raw.lastUpdated === 'string'
            ? new Date(raw.lastUpdated)
            : null;
        if (
          !observed ||
          !Number.isFinite(+observed) ||
          observed > new Date() ||
          observed < publication.publishedAt
        )
          throw new ServiceUnavailableException(
            'Instagram analytics lack a usable source timestamp',
          );
        const count = (value: unknown) =>
          typeof value === 'number' &&
          Number.isInteger(value) &&
          value >= 0 &&
          value <= 2147483647
            ? value
            : null;
        const measurements = {
          views: count(raw.views),
          reach: count(raw.reach),
          reactions: count(raw.likes),
          comments: count(raw.comments),
          shares: count(raw.shares),
          saves: count(raw.saves),
        };
        if (Object.values(measurements).every((value) => value === null))
          throw new ServiceUnavailableException(
            'Instagram returned no supported measurements',
          );
        const key =
          'zernio-instagram:' + post.id + ':' + observed.toISOString();
        return tx.contentMetric.upsert({
          where: { snapshotKey: key },
          update: { collectedAt: new Date() },
          create: {
            ...measurements,
            draftId: post.draftId,
            publicationId: post.id,
            platform: 'instagram',
            source: 'zernio-instagram',
            provenance: 'GET /v1/analytics platformAnalytics',
            capturedAt: observed,
            snapshotKey: key,
          },
        });
      },
      { timeout: 95000 },
    );
  }

  async officeReview(brandId: string, jobId: string, language: string | null) {
    const report = await this.intelligence.publicationReport(7, { brandId });
    const audience = await this.audience(brandId);
    const evidence = {
      measuredPosts: report.measuredPosts,
      metricIds: report.posts.flatMap(({ metricId }) =>
        metricId ? [metricId] : [],
      ),
      topics: audience.topics.slice(0, 5),
      freshness: report.freshness,
    };
    await this.db.officeInboxItem.upsert({
      where: { dedupeKey: 'growth-review:' + jobId },
      update: {},
      create: {
        dedupeKey: 'growth-review:' + jobId,
        kind: 'result',
        priority: 'normal',
        title: language === 'uz' ? 'O‘sish tahlili' : 'Growth review',
        message:
          language === 'uz'
            ? `${evidence.measuredPosts} ta o‘lchangan post, ${evidence.topics.length} ta auditoriya mavzusi.`
            : `${evidence.measuredPosts} measured publications and ${evidence.topics.length} audience topics.`,
        origin: 'Growth Analyst',
        reference: brandId,
        evidence,
        nextAction:
          language === 'uz'
            ? 'Growth Lab natijalarini ko‘rib chiqing.'
            : 'Review the evidence in Growth Lab.',
      },
    });
    return 'Growth review saved';
  }

  async importAudience(dto: AudienceSnapshotDto) {
    await this.brand(dto.brandId);
    const scope = {
      brandId: dto.brandId,
      platform: dto.platform,
      account: dto.account.trim(),
      source: 'manual',
      capturedAt: this.observed(dto.capturedAt),
    };
    const row = await this.db.audienceSnapshot.upsert({
      where: { brandId_platform_account_source_capturedAt: scope },
      update: {},
      create: {
        ...scope,
        provenance: dto.provenance.trim(),
        followers: dto.followers,
      },
    });
    if (row.followers !== dto.followers)
      throw new ConflictException('Audience snapshot already exists');
    return row;
  }

  async importSignal(dto: CommunitySignalDto) {
    await this.brand(dto.brandId);
    if (dto.publicationId)
      await this.publication(dto.publicationId, dto.brandId, dto.platform);
    const scope = {
      brandId: dto.brandId,
      platform: dto.platform,
      discussion: dto.discussion.trim(),
      externalId: dto.externalId.trim(),
    };
    return this.db.$transaction(async (tx) => {
      const signal = await tx.communitySignal.upsert({
        where: { brandId_platform_discussion_externalId: scope },
        update: {},
        create: {
          ...dto,
          ...scope,
          topic: dto.topic.trim().toLowerCase(),
          occurredAt: this.observed(dto.occurredAt),
        },
      });
      if (['correction', 'complaint', 'abuse'].includes(signal.category)) {
        const key =
          'community-review:' +
          createHash('sha256')
            .update(
              JSON.stringify([
                signal.brandId,
                signal.platform,
                signal.category,
                signal.topic,
                localDay(signal.occurredAt),
              ]),
            )
            .digest('hex');
        await tx.officeInboxItem.upsert({
          where: { dedupeKey: key },
          update: {},
          create: {
            dedupeKey: key,
            kind: 'crisis',
            priority: 'normal',
            title: 'Community feedback requires review',
            message:
              'An owner-imported community signal was flagged for review.',
            origin: 'Community Manager',
            reference: signal.id,
            nextAction:
              'Verify the feedback and assess the linked publication before taking action.',
          },
        });
      }
      return signal;
    });
  }

  async audience(brandId: string) {
    const signals = await this.db.communitySignal.findMany({
      where: {
        brandId,
        occurredAt: { gte: new Date(Date.now() - 30 * 86400000) },
      },
      orderBy: { occurredAt: 'desc' },
      take: 200,
    });
    const grouped = new Map<string, typeof signals>();
    for (const signal of signals.filter(({ category }) =>
      ['question', 'request', 'feedback'].includes(category),
    )) {
      const key = signal.platform + ':' + signal.topic;
      const group = grouped.get(key) ?? [];
      group.push(signal);
      grouped.set(key, group);
    }
    const [settings, replies] = await Promise.all([
      this.db.communityPolicy.findUnique({ where: { brandId } }),
      this.db.communityReply.findMany({
        where: { brandId },
        select: { id: true, status: true, reply: true },
        orderBy: { createdAt: 'desc' },
        take: 20,
      }),
    ]);
    return {
      signals,
      replies,
      policy: settings?.mode ?? 'disabled',
      audienceLearning: settings?.audienceLearning ?? false,
      sampleSize: signals.length,
      windowDays: 30,
      automaticSignals: signals.filter(
        (signal) => signal.source === 'community-agent',
      ).length,
      topics: [...grouped.values()]
        .map((group) => ({
          topic: group[0].topic,
          platform: group[0].platform,
          sample: group.length,
          discussions: new Set(group.map(({ discussion }) => discussion)).size,
          confidence:
            group.length >= 3
              ? 'repeated observed feedback'
              : 'limited feedback',
          evidenceIds: group.map(({ id }) => id),
        }))
        .sort((a, b) => b.sample - a.sample),
      capabilities: {
        source: 'owner imports and community signals',
        liveSync: settings?.audienceLearning ?? false,
        externalReplies: false,
      },
    };
  }

  async setAudienceLearning(brandId: string, enabled: boolean) {
    await this.brand(brandId);

    return this.db.communityPolicy.upsert({
      where: { brandId },
      create: { brandId, audienceLearning: enabled },
      update: { audienceLearning: enabled },
    });
  }

  async acceptFeedback(id: string) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "CommunitySignal" WHERE id = ${id} FOR UPDATE`;
      const signal = await tx.communitySignal.findUniqueOrThrow({
        where: { id },
      });
      if (!['question', 'request', 'feedback'].includes(signal.category))
        throw new ConflictException('Review sensitive feedback in the Inbox');
      const brand = await tx.brandProfile.findUniqueOrThrow({
        where: { id: signal.brandId },
      });
      const evidence = await tx.communitySignal.findMany({
        where: {
          brandId: brand.id,
          platform: signal.platform,
          topic: signal.topic,
          category: { in: ['question', 'request', 'feedback'] },
        },
        orderBy: { occurredAt: 'desc' },
        take: 8,
      });
      const topicKey =
        'feedback:' + createHash('sha256').update(signal.topic).digest('hex');
      const opportunity = await tx.contentOpportunity.upsert({
        where: { brandId_topicKey: { brandId: brand.id, topicKey } },
        update: {},
        create: {
          brandId: brand.id,
          topicKey,
          topic: signal.topic,
          ownerReviewedFeedback: true,
          taskId: '',
          runId: '',
          platform: signal.platform,
          format: 'text',
          audience: brand.audience,
          rationale:
            'Owner accepted audience feedback for editorial preparation.',
          angle:
            'Address the reported audience need with a practical explanation.',
          evidenceIds: [
            ...new Set([signal.id, ...evidence.map((item) => item.id)]),
          ],
          startDate: localDay(new Date()),
          endDate: localDay(new Date(), 30),
          timezone: ownerTimezone(),
          risks: [
            'Owner-imported observations may not represent the broader audience.',
          ],
        },
      });
      await tx.communitySignal.update({
        where: { id },
        data: { status: 'accepted', proposalId: opportunity.id },
      });
      return opportunity;
    });
  }

  async strategy(brandId: string, id?: string) {
    const brand = await this.brand(brandId);
    const report = await this.intelligence.publicationReport(30, { brandId });
    const audience = await this.audience(brandId);
    const measured = report.measuredPosts;
    const uz = brand.language === 'uz';
    const reviewAt = new Date(Date.now() + 30 * 86400000);
    const proposal = {
      stage:
        measured >= 6
          ? 'measured'
          : measured
            ? 'limited'
            : 'no measured history',
      objective: uz
        ? 'Barqaror, foydali va o‘lchanadigan kontent rejasini sinash.'
        : 'Test a consistent, useful and measurable editorial plan.',
      audience: brand.audience,
      evidence: {
        publications: report.posts.length,
        measured,
        metricIds: report.posts.flatMap(({ metricId }) =>
          metricId ? [metricId] : [],
        ),
        cohorts: report.cohorts.slice(0, 10),
        feedback: audience.topics.slice(0, 5),
      },
      actions:
        measured >= 6
          ? uz
            ? [
                'Bir platformadagi o‘xshash postlarni bir xil muddatda taqqoslang.',
              ]
            : ['Compare comparable posts on one platform at the same age.']
          : uz
            ? [
                'Muntazam foydali ta’limiy seriyani tayyorlang va savollarni yozib boring.',
              ]
            : [
                'Prepare a consistent educational series and record genuine audience questions.',
              ],
      expectedBenefit: uz
        ? 'Kontent qarorlari uchun takrorlanadigan dalillar.'
        : 'Repeatable evidence for editorial decisions.',
      measurement: uz
        ? 'Bir xil kuzatuv muddatida platforma bo‘yicha natijalarni yig‘ing.'
        : 'Record same-age observations within each platform.',
      uncertainty: uz
        ? 'Tanlangan namuna butun auditoriyani ifodalamasligi mumkin.'
        : 'The observed sample may not represent the entire audience.',
    };
    const data = { brandId, proposal, reviewAt };
    return id
      ? this.db.growthStrategy.upsert({
          where: { id },
          update: {},
          create: { id, ...data },
        })
      : this.db.growthStrategy.create({ data });
  }

  async approveStrategy(id: string) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "GrowthStrategy" WHERE id = ${id} FOR UPDATE`;
      const row = await tx.growthStrategy.findUniqueOrThrow({ where: { id } });
      if (row.status === 'approved') return row;
      await tx.$queryRaw`SELECT id FROM "BrandProfile" WHERE id = ${row.brandId} FOR UPDATE`;
      const previous = await tx.growthStrategy.findMany({
        where: { brandId: row.brandId, status: 'approved' },
        select: { id: true, memoryId: true },
      });
      await tx.agentMemory.updateMany({
        where: {
          id: {
            in: previous.flatMap(({ memoryId }) =>
              memoryId ? [memoryId] : [],
            ),
          },
        },
        data: { archivedAt: new Date() },
      });
      await tx.growthStrategy.updateMany({
        where: { id: { in: previous.map(({ id }) => id) } },
        data: { status: 'superseded' },
      });
      const proposal = row.proposal as {
        actions: string[];
        measurement: string;
      };
      const memory = await tx.agentMemory.create({
        data: {
          brandId: row.brandId,
          kind: 'preference',
          provenance: 'owner-approved-growth-strategy:' + id,
          content: proposal.actions.join(' ') + ' ' + proposal.measurement,
        },
      });
      return tx.growthStrategy.update({
        where: { id },
        data: { status: 'approved', memoryId: memory.id },
      });
    });
  }

  async policy(brandId: string, mode: string) {
    await this.brand(brandId);
    if (mode === 'automatic')
      throw new ForbiddenException('Automatic community delivery unavailable');
    return this.db.communityPolicy.upsert({
      where: { brandId },
      create: { brandId, mode },
      update: { mode },
    });
  }

  async approveReply(id: string) {
    return this.db.$transaction(async (tx) => {
      const reply = await tx.communityReply.findUniqueOrThrow({
        where: { id },
      });
      const policy = await tx.communityPolicy.findUnique({
        where: { brandId: reply.brandId },
      });
      if (policy?.mode !== 'owner-approved')
        throw new ForbiddenException('Owner-approved reply mode is required');
      await tx.$queryRaw`SELECT "brandId" FROM "CommunityPolicy" WHERE "brandId" = ${reply.brandId} FOR UPDATE`;
      const current = await tx.communityPolicy.findUnique({
        where: { brandId: reply.brandId },
      });
      if (current?.mode !== 'owner-approved')
        throw new ForbiddenException('Reply policy changed');
      return tx.communityReply.update({
        where: { id },
        data: { status: 'approved' },
      });
    });
  }

  async publication(id: string, brandId: string, platform: string) {
    const [publication] = await this.db.$queryRaw<
      Array<{ id: string; publishedAt: Date }>
    >`
      SELECT p.id, p."publishedAt" FROM "Publication" p
      JOIN "ContentDraft" d ON d.id = p."draftId" JOIN "AgentRun" r ON r.id = d."copyRunId"
      WHERE r."brandId" = ${brandId} AND p.id = ${id} AND p.platform = ${platform}
        AND p.status = 'PUBLISHED' AND p."publishedAt" IS NOT NULL`;
    if (!publication)
      throw new ConflictException(
        'Confirmed publication unavailable for this brand and platform',
      );
    return publication;
  }

  async experiment(dto: ExperimentDto, id?: string) {
    await this.brand(dto.brandId);
    return id
      ? this.db.growthExperiment.upsert({
          where: { id },
          create: { id, ...dto },
          update: {},
        })
      : this.db.growthExperiment.create({ data: dto });
  }

  async assign(id: string, dto: AssignExperimentDto) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "GrowthExperiment" WHERE id = ${id} FOR UPDATE`;
      const row = await tx.growthExperiment.findUniqueOrThrow({
        where: { id },
      });
      if (
        !['approved', 'collecting'].includes(row.status) ||
        !row.variants.includes(dto.variant)
      )
        throw new ConflictException(
          'Approve the experiment and select a configured variant',
        );
      const assignments = row.assignments as Record<string, string>;
      if (Object.hasOwn(assignments, dto.publicationId)) {
        if (assignments[dto.publicationId] !== dto.variant)
          throw new ConflictException('Publication already assigned');
        return row;
      }
      if (Object.keys(assignments).length >= 80)
        throw new ConflictException('Experiment sample limit reached');
      await this.publication(dto.publicationId, row.brandId, row.platform);
      return tx.growthExperiment.update({
        where: { id },
        data: {
          status: 'collecting',
          assignments: { ...assignments, [dto.publicationId]: dto.variant },
        },
      });
    });
  }

  async experimentAction(
    id: string,
    action: ExperimentActionDto['action'],
    now = new Date(),
  ) {
    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "GrowthExperiment" WHERE id = ${id} FOR UPDATE`;
      const row = await tx.growthExperiment.findUniqueOrThrow({
        where: { id },
      });
      if (action !== 'evaluate') {
        const status = action === 'approve' ? 'approved' : 'cancelled';
        if (row.status === status) return row;
        if (
          action === 'approve'
            ? row.status !== 'proposed'
            : !['proposed', 'approved', 'collecting'].includes(row.status)
        )
          throw new ConflictException('Experiment transition unavailable');
        return tx.growthExperiment.update({ where: { id }, data: { status } });
      }
      if (['completed', 'inconclusive'].includes(row.status)) return row;
      if (row.status !== 'collecting')
        throw new ConflictException('No approved experiment sample');
      const assignments = row.assignments as Record<string, string>;
      const publications = await tx.publication.findMany({
        where: { id: { in: Object.keys(assignments) } },
      });
      const window = row.windowHours * 3600000;
      // Compare the same capture age, allowing a bounded collection delay.
      const tolerance = Math.min(6 * 3600000, window / 10);
      const metric = experimentMetrics.find((item) => item === row.metric);
      if (!metric) throw new ConflictException('Metric unavailable');
      const samples = new Map(
        row.variants.map((variant) => [
          variant,
          [] as { id: string; value: number }[],
        ]),
      );
      let waiting = false;
      for (const post of publications) {
        if (!post.publishedAt || post.status !== 'PUBLISHED') continue;
        const at = +post.publishedAt + window;
        const records = await tx.contentMetric.findMany({
          where: {
            publicationId: post.id,
            source: 'manual',
            capturedAt: {
              gte: new Date(at),
              lte: new Date(Math.min(+now, at + tolerance)),
            },
            [metric]: { not: null },
          },
          orderBy: [{ capturedAt: 'asc' }, { id: 'asc' }],
          take: 1,
        });
        const value = records[0]?.[metric];
        if (value != null)
          samples.get(assignments[post.id])?.push({ id: records[0].id, value });
        else if (+now < at + tolerance) waiting = true;
      }
      const variants = [...samples].map(([variant, values]) => ({
        variant,
        sample: values.length,
        mean: values.length
          ? values.reduce((sum, sample) => sum + sample.value, 0) /
            values.length
          : null,
        evidenceIds: values.map(({ id }) => id),
      }));
      const sufficient = variants.every(
        ({ sample }) => sample >= row.minimumSample,
      );
      return tx.growthExperiment.update({
        where: { id },
        data: {
          status: waiting
            ? 'collecting'
            : sufficient
              ? 'completed'
              : 'inconclusive',
          result: {
            variants,
            method: 'observational',
            confidence: sufficient ? 'descriptive only' : 'insufficient sample',
            conclusion: sufficient
              ? 'Observed means describe this sample. Confounding and audience selection remain possible.'
              : 'The minimum comparable sample has not been reached.',
          },
        },
      });
    });
  }
}
