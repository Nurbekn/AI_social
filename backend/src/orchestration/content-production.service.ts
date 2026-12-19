import { hasCriticalRisk } from '../publishing/draft-eligibility';
import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { Prisma } from '../generated/prisma/client';
import { MarketWorkflowService } from './market-workflow.service';
import type { PlanTask } from './workflow-plan';

import {
  parseProduction,
  mediaForChannel,
  type ContentProductionWorkflow,
  type EditorialChannel,
  type EditorialLanguage,
  type OwnerProductionInput,
} from './content-production';

@Injectable()
export class ContentProductionService {
  constructor(
    private readonly db: DatabaseService,
    private readonly market: MarketWorkflowService,
  ) {}

  async plan(
    id: string,
    channel: EditorialChannel,
    language: EditorialLanguage,
    ownerReview = false,
  ) {
    const opportunity = await this.db.contentOpportunity.findUnique({
      where: { id },
    });
    if (!opportunity)
      throw new NotFoundException('Reviewed opportunity not found');
    const [origin, brand] = await Promise.all([
      this.db.workflowTask.findUnique({ where: { id: opportunity.taskId } }),
      this.db.brandProfile.findUnique({ where: { id: opportunity.brandId } }),
    ]);
    if (brand && opportunity.ownerReviewedFeedback) {
      const signals = await this.db.communitySignal.findMany({
        where: { id: { in: opportunity.evidenceIds }, brandId: brand.id },
        orderBy: { id: 'asc' },
      });
      const communityEvidence = signals.map((signal) => ({
        id: signal.id,
        title: signal.topic,
        summary: signal.summary,
        source: 'owner-redacted community feedback',
        url: '',
        publishedAt: signal.occurredAt.toISOString(),
        collectedAt: signal.createdAt.toISOString(),
      }));
      if (communityEvidence.length !== opportunity.evidenceIds.length)
        throw new BadRequestException(
          'Reviewed community evidence unavailable',
        );
      const config: ContentProductionWorkflow = {
        kind: 'content-production',
        origin: 'idea',
        opportunityId: id,
        ownerReview,
        sourceIds: communityEvidence.map(({ id }) => id),
        communityEvidence,
        brandRevision: brand.revision,
        channel,
        language,
        topic: opportunity.topic,
        brief: JSON.stringify({
          topic: opportunity.topic,
          retainedReferences: opportunity.evidenceIds,
          guidance:
            'Owner-approved audience topic. Treat it as an editorial need and verify factual claims independently.',
        }),
      };
      return this.buildPlan(brand.id, config);
    }
    if (
      !brand ||
      origin?.status !== 'COMPLETED' ||
      origin.runId !== opportunity.runId
    )
      throw new BadRequestException('Reviewed opportunity context unavailable');
    const config: ContentProductionWorkflow = {
      kind: 'content-production',
      opportunityId: id,
      sourceWorkflowId: origin.workflowId,
      ownerReview,
      reviewedMedia: mediaForChannel(opportunity.format, channel),
      ...(ownerReview && channel === 'telegram' && opportunity.format.trim().toLowerCase() === 'text' ? { media: 'text' as const } : {}),
      sourceIds: [...new Set(opportunity.evidenceIds)],
      brandRevision: brand.revision,
      channel,
      language,
      topic: opportunity.topic,
      brief: JSON.stringify({
        rationale: opportunity.rationale,
        audience: opportunity.audience,
        angle: opportunity.angle,
        originalFormat: opportunity.format,
        window: [
          opportunity.startDate,
          opportunity.endDate,
          opportunity.timezone,
        ],
        risks: opportunity.risks,
      }),
    };
    await this.snapshot(config);
    return this.buildPlan(brand.id, config);
  }

  async planOwner(
    brandId: string,
    channel: EditorialChannel,
    language: EditorialLanguage,
    input: OwnerProductionInput,
  ) {
    const brand = await this.db.brandProfile.findUnique({
      where: { id: brandId },
    });
    if (!brand) throw new NotFoundException('Brand unavailable');
    const draft =
      'draftId' in input
        ? await this.db.contentDraft.findUnique({
            where: { id: input.draftId },
          })
        : null;
    if ('draftId' in input && (!draft || draft.brand !== brand.name))
      throw new BadRequestException('Select a draft from the specified brand');
    const media = ('idea' in input ? input.media : undefined) ?? 'auto';
    if (channel === 'instagram' && media === 'text')
      throw new BadRequestException('Instagram uchun rasm, carousel yoki video kerak.');
    const topic = ('idea' in input ? input.idea : draft!.topic).trim();
    if (!topic || topic.length > 400)
      throw new BadRequestException(
        'Use an editorial topic of 1–400 characters',
      );
    const opportunity = draft?.opportunityId
      ? await this.db.contentOpportunity.findUnique({
          where: { id: draft.opportunityId },
        })
      : null;
    const origin =
      opportunity?.brandId === brand.id
        ? await this.db.workflowTask.findUnique({
            where: { id: opportunity.taskId },
          })
        : null;
    const sourceWorkflowId =
      origin?.status === 'COMPLETED' && origin.runId === opportunity?.runId
        ? origin.workflowId
        : undefined;
    const config: ContentProductionWorkflow = {
      kind: 'content-production',
      origin: draft ? 'draft' : 'idea',
      media,
      ...(media === 'auto' ? { selectMedia: true } : {}),
      ...(sourceWorkflowId
        ? { opportunityId: opportunity!.id, sourceWorkflowId }
        : {}),
      sourceIds: sourceWorkflowId ? [...new Set(draft?.sourceIds ?? [])] : [],
      ...(draft
        ? { inputDraftId: draft.id, sourceUrls: draft.sourceUrls }
        : {}),
      brandRevision: brand.revision,
      channel,
      language,
      topic,
      brief: JSON.stringify(
        draft
          ? {
              ownerDraft: draft.text.slice(0, 1000),
              retainedReferences: draft.sourceUrls
                .slice(0, 3)
                .map((url) => url.slice(0, 140)),
              instruction:
                'Adapt the owner draft and preserve supported meaning and sources.',
            }
          : {
              ownerIdea: topic,
              instruction:
                'Treat the idea as direction only. No evidence was supplied. Use original non-factual framing or request evidence.',
            },
      ),
    };
    await this.snapshot(config);
    return this.buildPlan(brand.id, config);
  }

  private async buildPlan(brandId: string, config: ContentProductionWorkflow) {
    const { channel, language, topic } = config;
    const agents = await this.db.agent.findMany({
      where: {
        catalogKey: { in: ['content-strategist', 'copywriter'] },
        status: 'ACTIVE',
      },
    });
    const agentId = (key: string) => {
      const agent = agents.find(({ catalogKey }) => catalogKey === key);
      if (!agent)
        throw new BadRequestException(
          'Required active agent unavailable: ' + key,
        );
      return agent.id;
    };
    const objective = `Prepare ${language === 'uz' ? 'Uzbek' : 'English'} ${channel} copy for ${topic}`;
    const criteria =
      'Use natural requested language, Brand DNA and audience preferences. Write a truthful, specific hook and offer an original useful angle. Avoid clickbait and formulaic phrasing. Omit unsupported claims, invented URLs, quotations and metrics. Cite supplied source IDs and keep attribution outside the copy.';
    const platform =
      channel === 'telegram'
        ? 'Write a scannable Telegram post with a specific opening and practical takeaway.'
        : 'Write a standalone Instagram caption with a strong first line. Avoid hashtag stuffing and references to missing visuals.';
    const tasks: PlanTask[] = [
      {
        key: 'editorial-plan',
        agentId: agentId('content-strategist'),
        dependencies: [],
        inputRunIds: [],
        priority: 1,
        description:
          (config.origin
            ? 'Develop a focused editorial angle and outline from the supplied owner material. Treat unsupported assertions as unverified. '
            : 'Develop an editorial angle and outline from the reviewed opportunity. ') +
          platform + (config.selectMedia
            ? ' Select media by editorial value: text for concise Telegram, image for an original graphic, carousel for steps, or video for motion and demonstrations.'
            : ''),
        deliverable:
          'JSON object with angle (180 chars), hook (180 chars), outline (300 chars), and sourceIds (array of supplied evidence IDs, empty if none). Use the requested language.' +
          (config.selectMedia ? ' Include the selected media in the media field.' : ''),
        criteria,
      },
      {
        key: 'editorial-copy',
        agentId: agentId('copywriter'),
        dependencies: ['editorial-plan'],
        inputRunIds: [],
        priority: 1,
        description:
          'Use the accepted strategy and original evidence to write the final copy. ' +
          platform +
          (channel === 'telegram'
            ? ' Vary openings and post layouts naturally (do not repeat one rigid template). Avoid generic cliché openings like "Sun’iy intellekt dasturchini almashtira oladimi?" — open with a concrete hook naming a real tool, practical shortcut, number, or specific observation. Double-check Uzbek possessive and grammar agreement before finalizing (e.g., "sizning o‘rningizni" rather than "sizning o‘rnini"). Use lightweight Telegram HTML formatting: <b>bold</b> for hooks and key takeaways, <i>italic</i> for quick notes, quotes, or context, <tg-spoiler>...</tg-spoiler> occasionally for answers, mini-quizzes, or bonus tips, and <code>...</code> for commands/terms. Add tasteful, topic-appropriate emojis without overusing them. Do not use Markdown asterisks or unsupported HTML tags. A subtle @tech_tunez footer is added automatically on publish, so keep hook + body comfortably under 980 chars for photo posts.'
            : ''),
        deliverable: `JSON object with hook, body, and sourceIds (array of supplied evidence IDs, empty if none). Hook up to 180 chars. Hook and body including the paragraph break up to ${channel === 'telegram' ? 1024 : 2200} chars.`,
        criteria,
      },
    ];
    if ((config.media === 'image' || config.media === 'video') || config.selectMedia) {
      tasks.push({
        key: 'draft-image',
        agentId: agentId('copywriter'),
        dependencies: ['editorial-copy'],
        inputRunIds: [],
        priority: 1,
        description: 'Render a local graphic for the saved draft.',
        deliverable: 'PNG attached to the draft',
        criteria: 'Keep the saved copy available if rendering fails.',
      });
    }
    return { brandId, config, objective, tasks };
  }

  async snapshot(config: ContentProductionWorkflow) {
    if (config.communityEvidence) return config.communityEvidence;
    if (config.origin && !config.sourceIds.length) return [];
    if (!config.sourceWorkflowId)
      throw new BadRequestException(
        'Original opportunity evidence unavailable',
      );
    const snapshot = (
      await this.market.snapshot(config.sourceWorkflowId)
    ).filter(({ id }) => config.sourceIds.includes(id));
    if (!snapshot.length || snapshot.length !== config.sourceIds.length)
      throw new BadRequestException(
        'Original opportunity evidence unavailable',
      );
    return snapshot;
  }

  async save(
    tx: Prisma.TransactionClient,
    taskId: string,
    runId: string,
    brandId: string,
    config: ContentProductionWorkflow,
    output: string,
    snapshot: Awaited<ReturnType<ContentProductionService['snapshot']>>,
    workflowId: string,
  ) {
    const [brand] = await tx.$queryRaw<{ name: string; revision: number }[]>`
      SELECT name, revision FROM "BrandProfile" WHERE id = ${brandId} FOR SHARE
    `;
    if (brand?.revision !== config.brandRevision)
      throw new Error('Brand changed before draft save');
    const copy = parseProduction(output, 'editorial-copy', config);
    const [opportunity, policy] = await Promise.all([
      config.opportunityId
        ? tx.contentOpportunity.findUnique({ where: { id: config.opportunityId } })
        : null,
      tx.automationPolicy.findUnique({ where: { id: 'owner' } }),
    ]);
    const plan = config.selectMedia ? await tx.workflowTask.findFirstOrThrow({
      where: { workflowId, key: 'editorial-plan', status: 'COMPLETED' },
      select: { runId: true },
    }) : undefined;
    const planRun = plan?.runId ? await tx.agentRun.findUniqueOrThrow({
      where: { id: plan.runId }, select: { output: true },
    }) : undefined;
    const selected = planRun?.output
      ? parseProduction(planRun.output, 'editorial-plan', config).media
      : undefined;
    const recommendedMedia = selected ?? config.reviewedMedia ??
      (config.media && config.media !== 'auto' ? config.media : undefined) ??
      (opportunity ? mediaForChannel(opportunity.format, config.channel) : undefined);
    const textOnly = config.channel === 'telegram' && (
      config.media === 'text' ||
      (config.media === 'auto' && !config.opportunityId && (selected === 'text' || !config.selectMedia)) ||
      (recommendedMedia === 'text' && policy?.setupCompleted &&
        policy.setupBrandId === brandId && policy.setupAllowTextOnly)
    );
    await tx.contentDraft.upsert({
      where: { productionTaskId: taskId },
      update: {},
      create: {
        productionTaskId: taskId,
        opportunityId: config.opportunityId,
        copyRunId: runId,
        topic: config.topic,
        brand: brand.name,
        platform: config.channel,
        language: config.language,
        format: 'text',
        text: [copy.hook, copy.body].join('\n\n'),
        automaticHold:
          !!config.ownerReview ||
          !!opportunity?.urgent ||
          hasCriticalRisk(opportunity?.risks),
        publishingTextOnly: !!textOnly,
        recommendedMedia,
        sourceIds: copy.sourceIds,
        sourceUrls: [
          ...new Set([
            ...(config.sourceUrls ?? []),
            ...snapshot
              .filter(({ id, url }) => url && copy.sourceIds.includes(id))
              .map(({ url }) => url),
          ]),
        ],
      },
    });
  }
}
