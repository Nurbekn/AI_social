import type { WorkflowContext } from '../agent-runtime/agent-context.service';
import {
  Injectable,
  BadRequestException,
  NotFoundException,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { AgentRuntimeService } from '../agent-runtime/agent-runtime.service';
import { OrchestrationService } from '../orchestration/orchestration.service';
import type {
  CreateBrandDto,
  UpdateBrandDto,
  CreateBriefDto,
  WriteContentDto,
} from './editorial.dto';

@Injectable()
export class EditorialService {
  constructor(
    private readonly db: DatabaseService,
    private readonly runtime: AgentRuntimeService,
    private readonly orchestration: OrchestrationService,
  ) {}

  listBrands() {
    return this.db.brandProfile.findMany({ orderBy: { createdAt: 'desc' } });
  }
  createBrand(dto: CreateBrandDto) {
    return this.db.brandProfile.create({ data: dto });
  }

  updateBrand(id: string, dto: UpdateBrandDto) {
    const { expectedRevision, ...data } = dto;
    return this.db.$transaction(async (tx) => {
      const result = await tx.brandProfile.updateMany({
        where: { id, revision: expectedRevision },
        data: { ...data, revision: { increment: 1 } },
      });
      if (result.count !== 1)
        throw new ConflictException('Brand missing or revision changed');
      return tx.brandProfile.findUniqueOrThrow({ where: { id } });
    });
  }

  async createBrief(dto: CreateBriefDto) {
    if (dto.researcherRequestId === dto.trendRequestId)
      throw new BadRequestException('Request IDs must differ');
    const brand = await this.db.brandProfile.findUnique({
      where: { id: dto.brandId },
    });
    if (!brand) throw new NotFoundException('Brand not found');
    const items = await this.db.researchItem.findMany({
      where: { id: { in: dto.sourceIds } },
      orderBy: { id: 'asc' },
    });
    if (items.length !== dto.sourceIds.length)
      throw new NotFoundException('Research source missing');
    const brandContext = JSON.stringify({
      name: brand.name,
      audience: brand.audience,
      tone: brand.tone,
      language: brand.language,
      rules: brand.rules,
      keywords: brand.keywords,
    });
    const evidence = JSON.stringify(
      items.map((item) => ({
        id: item.id,
        source: item.source,
        title: item.title.slice(0, 220),
        summary: item.summary.slice(0, 500),
        publishedAt: item.publishedAt,
      })),
    );
    const research = await this.runAgent(
      'research',
      dto.researcherRequestId,
      'Analyze the supplied source excerpts. Identify supported claims and source IDs, uncertainties, missing evidence, and practical audience value. Do not claim independent verification.',
      brand.id,
      {
        evidence: items.map((item) => ({
          id: item.id,
          content: JSON.stringify({
            source: item.source,
            title: item.title.slice(0, 180),
            summary: item.summary.slice(0, 400),
            publishedAt: item.publishedAt,
          }),
        })),
      },
    );
    const trend = await this.runAgent(
      'trend-analyst',
      dto.trendRequestId,
      'Evaluate editorial opportunities from the research result. Recommend a content angle, audience value, timeliness and platform. Do not invent popularity or engagement metrics.',
      brand.id,
      { previousRunIds: [research.id] },
    );
    const brief = await this.db.marketBrief.upsert({
      where: { researchRunId: research.id },
      update: {},
      create: {
        brandId: brand.id,
        brandRevision: brand.revision,
        brandContext,
        evidence,
        sourceUrls: items.map((item) => item.url),
        researchRunId: research.id,
        trendRunId: trend.id,
        analysis: research.output!,
        recommendation: trend.output!,
      },
    });
    if (
      brief.trendRunId !== trend.id ||
      brief.brandId !== brand.id ||
      brief.brandRevision !== brand.revision ||
      brief.evidence !== evidence
    )
      throw new ConflictException('Brief request conflict');
    return brief;
  }

  private async runAgent(
    catalogKey: string,
    requestId: string,
    task: string,
    brandId: string,
    workflow: WorkflowContext,
  ) {
    if (task.length > 8000)
      throw new BadRequestException('Editorial context too large');
    const agent = await this.db.agent.findUnique({ where: { catalogKey } });
    if (!agent) throw new NotFoundException('Required agent missing');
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

  async write(dto: WriteContentDto) {
    const brief = await this.db.marketBrief.findUnique({
      where: { id: dto.briefId },
      include: { brand: true },
    });
    if (!brief) throw new NotFoundException('Market brief missing');
    if (brief.brand.revision !== brief.brandRevision)
      throw new ConflictException('Brand changed. Create a new brief.');
    return this.orchestration.createContent(
      {
        copywriterRequestId: dto.copywriterRequestId,
        designerRequestId: dto.designerRequestId,
        topic: dto.topic,
        brand: brief.brand.name,
        format: dto.platform === 'instagram' ? 'portrait' : 'square',
      },
      {
        briefId: brief.id,
        platform: dto.platform,
        brandId: brief.brandId,
        workflow: {
          previousRunIds: [brief.researchRunId, brief.trendRunId],
          evidence: [
            { id: `brief:${brief.id}:sources`, content: brief.evidence },
            { id: `brief:${brief.id}:analysis`, content: brief.analysis },
            {
              id: `brief:${brief.id}:recommendation`,
              content: brief.recommendation,
            },
          ],
        },
        sourceUrls: brief.sourceUrls,
      },
    );
  }
}
