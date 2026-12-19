import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type {
  ContentDraft,
  Prisma,
  VisualBriefRevision,
} from '../generated/prisma/client';
import { publicUrl } from '../research/public-url';
import {
  validateImagePrompt,
  validateVisualBrief,
  visualOutput,
  type VisualBrief,
  type VisualSource,
  type VisualWorkflow,
} from '../creative/visual-brief';
import { MarketWorkflowService } from './market-workflow.service';
import type { PlanTask } from './workflow-plan';

export const PHOTOJOURNALISM_STYLE_RULES =
  'Authentic 35mm or 50mm f/1.8 documentary photojournalism style (Reuters / The Verge / Bloomberg editorial photography look): depict ONE concrete physical subject or real-world scene matching the exact post topic and Brand DNA, with natural ambient lighting, realistic depth of field, and subtle film grain. Strictly NO neon glow, NO cyberpunk, NO holograms, NO floating icons, NO 3D CGI look, NO embedded text/letters/logos, and NO multi-person crowd faces.';

export function buildPhotojournalismBriefCriteria(brand: {
  name: string;
  keywords?: string[] | null;
  researchPriorities?: unknown;
}): string {
  const priorities =
    brand.researchPriorities &&
    typeof brand.researchPriorities === 'object' &&
    !Array.isArray(brand.researchPriorities)
      ? (brand.researchPriorities as Record<string, unknown>)
      : null;
  const customVisual =
    typeof priorities?.visualStyle === 'string' && priorities.visualStyle.trim()
      ? priorities.visualStyle.trim()
      : null;
  const niche =
    typeof priorities?.niche === 'string' && priorities.niche.trim()
      ? priorities.niche.trim()
      : brand.keywords?.slice(0, 4).join(', ');
  const brandContext = customVisual
    ? `Adapt tone and subject to ${brand.name}${niche ? ` (${niche})` : ''} (${customVisual}). `
    : `Match the concrete physical subject and scene directly to ${brand.name}'s niche${niche ? ` (${niche})` : ''} and the exact post topic. `;

  return (
    'Follow Brand DNA and source evidence. Specify hierarchy, contrast, legible mobile framing, safe margins and useful alt text. ' +
    PHOTOJOURNALISM_STYLE_RULES +
    ' ' +
    brandContext +
    'Avoid repetitive templates, generic AI aesthetics, bright cream/yellow flat clipart backgrounds, gray SVG text-box cards, clutter and unsupported visual claims. ' +
    'Treat media as references only and never imply download, generation or cleared rights.'
  );
}

function briefData(row: VisualBriefRevision) {
  return row.brief as unknown as VisualBrief;
}

@Injectable()
export class VisualBriefService {
  constructor(
    private readonly db: DatabaseService,
    private readonly market: MarketWorkflowService,
  ) {}

  private latest(db: Prisma.TransactionClient, draftId: string) {
    return db.visualBriefRevision.findFirst({
      where: { draftId },
      orderBy: { revision: 'desc' },
    });
  }

  private async draft(id: string) {
    const draft = await this.db.contentDraft.findUnique({
      where: { id },
      omit: { image: true },
    });
    if (!draft) throw new NotFoundException('Draft not found');
    return draft;
  }

  private async context(draft: Omit<ContentDraft, 'image'>) {
    const opportunity = draft.opportunityId
      ? await this.db.contentOpportunity.findUnique({
          where: { id: draft.opportunityId },
        })
      : null;
    const editorial = draft.editorialBriefId
      ? await this.db.marketBrief.findUnique({
          where: { id: draft.editorialBriefId },
        })
      : null;
    const brandId = opportunity?.brandId ?? editorial?.brandId;
    const brands = await this.db.brandProfile.findMany({
      where: brandId
        ? { id: brandId }
        : { name: { equals: draft.brand, mode: 'insensitive' } },
      take: 2,
      select: { id: true, name: true, revision: true, keywords: true, researchPriorities: true },
    });
    if (
      brands.length !== 1 ||
      (!opportunity && draft.opportunityId) ||
      (!editorial && draft.editorialBriefId)
    )
      throw new BadRequestException(
        'Creative preparation requires an unambiguous Brand DNA profile',
      );

    const origin = opportunity
      ? await this.db.workflowTask.findUnique({
          where: { id: opportunity.taskId },
          select: { workflowId: true },
        })
      : null;
    const snapshot = origin
      ? await this.market.snapshot(origin.workflowId)
      : [];
    const records = await this.db.researchItem.findMany({
      where: {
        ...(draft.sourceIds.length ? { id: { in: draft.sourceIds } } : {}),
        url: { in: draft.sourceUrls },
      },
      select: {
        id: true,
        url: true,
        title: true,
        summary: true,
        mediaUrls: true,
      },
      orderBy: { id: 'asc' },
      take: 6,
    });
    const safeMedia = (urls: string[]) =>
      urls
        .filter((url) => {
          try {
            publicUrl(url);
            return url.length <= 500;
          } catch {
            return false;
          }
        })
        .slice(0, 2);
    const sources: VisualSource[] = (
      opportunity
        ? snapshot
            .filter(({ id }) => draft.sourceIds.includes(id))
            .map((item) => ({
              ...item,
              mediaUrls:
                records.find(
                  ({ id, url }) => id === item.id && url === item.url,
                )?.mediaUrls ?? [],
            }))
        : records
    ).map(({ id, url, title, summary, mediaUrls }) => ({
      id,
      url,
      title: title.slice(0, 140),
      summary: summary.slice(0, 200),
      mediaUrls: safeMedia(mediaUrls),
    }));
    if (
      opportunity &&
      (!sources.length || sources.length !== draft.sourceIds.length)
    )
      throw new BadRequestException('Original draft evidence is unavailable');
    return { brand: brands[0], sources };
  }

  async plan(draftId: string, mode: VisualWorkflow['mode']) {
    const draft = await this.draft(draftId);
    const [{ brand, sources }, previous, designer] = await Promise.all([
      this.context(draft),
      this.latest(this.db, draftId),
      this.db.agent.findUnique({ where: { catalogKey: 'designer' } }),
    ]);
    if (designer?.status !== 'ACTIVE')
      throw new BadRequestException('Active Designer is required');
    if (
      mode === 'prompt' &&
      (!previous ||
        previous.draftRevision !== draft.copyRevision ||
        previous.brandRevision !== brand.revision)
    )
      throw new ConflictException(
        'Prepare a current visual brief before regenerating its image prompt',
      );
    const aspectRatio =
      draft.platform === 'instagram' ||
      (draft.platform !== 'telegram' && draft.format === 'portrait')
        ? '4:5'
        : '1:1';
    const config: VisualWorkflow = {
      kind: 'visual-brief',
      draftId,
      draftRevision: draft.copyRevision,
      brandRevision: brand.revision,
      baseRevision: previous?.revision ?? 0,
      aspectRatio,
      mode,
      sources:
        mode === 'prompt' && previous
          ? (previous.sources as unknown as VisualSource[])
          : sources,
    };
    const objective = 'Prepare a visual brief for ' + draft.topic;
    const task: PlanTask = {
      key: 'visual-brief',
      agentId: designer.id,
      dependencies: [],
      inputRunIds: [],
      priority: 1,
      description: `Plan visuals for the saved ${draft.platform ?? 'general'} draft in ${draft.language ?? 'the draft language'}. Use a ${aspectRatio} aspect ratio. Use prior direction when regenerating. Original graphics are the default; reference recorded media only when relevant and mark usage rights as requiring review.`,
      deliverable:
        mode === 'prompt'
          ? 'JSON object with only imagePrompt, a standalone generation prompt up to 850 characters consistent with the current brief.'
          : 'JSON object with concept, objective, composition, hierarchy, typography, imagePrompt, branding, watermark, altText and readability as text; aspectRatio as a string; palette as 2–5 hex colors; mediaSourceIds as an array of supplied IDs with media (empty for original graphics). Explain any watermark omission.',
      criteria: buildPhotojournalismBriefCriteria(brand),
    };
    return { config, brandId: brand.id, objective, tasks: [task] };
  }

  async inputs(config: VisualWorkflow, brandId: string) {
    const [draft, previous, brand] = await Promise.all([
      this.draft(config.draftId),
      this.latest(this.db, config.draftId),
      this.db.brandProfile.findUnique({
        where: { id: brandId },
        select: {
          revision: true,
          tone: true,
          rules: true,
          audience: true,
          keywords: true,
        },
      }),
    ]);
    if (
      draft.copyRevision !== config.draftRevision ||
      (previous?.revision ?? 0) !== config.baseRevision ||
      brand?.revision !== config.brandRevision
    )
      throw new ConflictException(
        'Draft, Brand DNA or visual brief changed. Request a new preparation.',
      );
    const text =
      draft.text.length > 1300
        ? draft.text.slice(0, 950) + '\n[excerpt]\n' + draft.text.slice(-330)
        : draft.text;
    const evidence =
      text
        .match(/[\s\S]{1,650}/gu)
        ?.map((content, index) => ({ id: 'draft-text:' + index, content })) ??
      [];
    const base = previous ? briefData(previous) : undefined;
    if (base)
      evidence.push({
        id: 'prior-visual',
        content: JSON.stringify({
          concept: base.concept.slice(0, 120),
          composition: base.composition.slice(0, 130),
          palette: base.palette,
          typography: base.typography.slice(0, 80),
          branding: base.branding.slice(0, 80),
          imagePrompt: base.imagePrompt.slice(0, 110),
        }),
      });
    for (const source of config.sources) {
      evidence.push({
        id: source.id,
        content: JSON.stringify({
          title: source.title,
          summary: source.summary,
          hasMedia: !!source.mediaUrls.length,
          mediaReference: source.mediaUrls[0]?.slice(0, 180),
        }),
      });
    }
    return { base, brand, evidence };
  }

  private async lockDraft(tx: Prisma.TransactionClient, draftId: string) {
    const [draft] = await tx.$queryRaw<{ copyRevision: number }[]>`
      SELECT "copyRevision" FROM "ContentDraft" WHERE id = ${draftId} FOR UPDATE
    `;
    if (!draft) throw new NotFoundException('Draft not found');
    return draft;
  }

  async save(
    tx: Prisma.TransactionClient,
    taskId: string,
    run: { id: string; promptRevision: number },
    brandId: string,
    config: VisualWorkflow,
    brief: VisualBrief,
  ) {
    const draft = await this.lockDraft(tx, config.draftId);
    const [brand] = await tx.$queryRaw<{ revision: number }[]>`
      SELECT revision FROM "BrandProfile" WHERE id = ${brandId} FOR SHARE
    `;
    const current = await this.latest(tx, config.draftId);
    if (
      draft.copyRevision !== config.draftRevision ||
      brand?.revision !== config.brandRevision ||
      (current?.revision ?? 0) !== config.baseRevision
    )
      throw new ConflictException(
        'Draft, Brand DNA or visual brief changed. Request a new preparation.',
      );
    return tx.visualBriefRevision.create({
      data: {
        draftId: config.draftId,
        revision: config.baseRevision + 1,
        draftRevision: config.draftRevision,
        brandRevision: config.brandRevision,
        brandId,
        designerRunId: run.id,
        agentPromptRevision: run.promptRevision,
        workflowTaskId: taskId,
        brief,
        sources: config.sources.map((source) => ({ ...source })),
      },
    });
  }

  validate(output: string, config: VisualWorkflow, base?: VisualBrief) {
    return visualOutput(output, config, base);
  }

  edit(
    draftId: string,
    expectedRevision: number,
    brief?: object,
    imagePrompt?: string,
  ) {
    return this.db.$transaction(async (tx) => {
      await this.lockDraft(tx, draftId);
      const current = await this.latest(tx, draftId);
      if (!current || current.revision !== expectedRevision)
        throw new ConflictException('Visual brief revision changed');
      if ((brief === undefined) === (imagePrompt === undefined))
        throw new BadRequestException('Provide a visual brief or image prompt');
      const base = briefData(current);
      const sources = current.sources as unknown as VisualSource[];
      const value =
        brief === undefined
          ? { ...base, imagePrompt: validateImagePrompt(imagePrompt) }
          : validateVisualBrief(
              brief,
              base.aspectRatio,
              sources
                .filter(({ mediaUrls }) => mediaUrls.length)
                .map(({ id }) => id),
            );
      return tx.visualBriefRevision.create({
        data: {
          draftId,
          revision: current.revision + 1,
          draftRevision: current.draftRevision,
          brandRevision: current.brandRevision,
          brandId: current.brandId,
          designerRunId: current.designerRunId,
          agentPromptRevision: current.agentPromptRevision,
          brief: value,
          sources: current.sources as Prisma.InputJsonValue,
        },
      });
    });
  }

  async inspect(draftId: string, workflowId?: string) {
    const draft = await this.draft(draftId);
    const [history, latest, policy] = await Promise.all([
      this.db.visualBriefRevision.findMany({
        where: { draftId },
        orderBy: { revision: 'desc' },
        take: 20,
      }),
      this.db.workflowPlan.findFirst({
        where: { creativeDraftId: draftId, id: workflowId },
        orderBy: { createdAt: 'desc' },
        select: { id: true, tasks: { select: { status: true, detail: true } } },
      }),
      this.db.automationPolicy.findUnique({
        where: { id: 'owner' },
        select: { emergencyStop: true },
      }),
    ]);
    const task = latest?.tasks[0];
    const active =
      !!task &&
      [
        'QUEUED',
        'WAITING_DEPENDENCY',
        'RUNNING',
        'DEFERRED',
        'INTERRUPTED',
        'PAUSED',
      ].includes(task.status);
    const brief = history[0] ?? null;
    const brand = brief
      ? await this.db.brandProfile.findUnique({
          where: { id: brief.brandId },
          select: { revision: true },
        })
      : null;
    return {
      draftId,
      brief,
      history,
      briefStatus: !brief
        ? 'NOT_CREATED'
        : brief.draftRevision === draft.copyRevision &&
            brief.brandRevision === brand?.revision
          ? 'READY'
          : 'STALE',
      workflowId: latest?.id ?? null,
      workflowStatus: task?.status ?? null,
      detail: task?.detail ?? null,
      blockers: active
        ? [
            ...(policy?.emergencyStop ? ['Emergency stop is active.'] : []),
            ...(process.env.ENABLE_LOCAL_SCHEDULER !== 'true'
              ? ['Local scheduler is disabled.']
              : []),
          ]
        : [],
    };
  }
}
