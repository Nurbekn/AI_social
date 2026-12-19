import { createHash } from 'node:crypto';
import {
  Injectable,
  NotFoundException,
  ConflictException,
  BadRequestException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { GptAccountsService } from '../providers/gpt-accounts.service';
import { GeminiService } from '../google-providers/gemini.service';
import type { Prisma } from '../generated/prisma/client';
import type {
  CreateAgentDto,
  ImportAgentDto,
  UpdatePromptDto,
  RestorePromptDto,
  UpdateAgentModelDto,
} from './dto/agent.dto';

@Injectable()
export class AgentsService {
  constructor(private readonly db: DatabaseService, private readonly gpt: GptAccountsService, private readonly gemini: GeminiService) {}

  async validateModel(dto: UpdateAgentModelDto) {
    const id = dto.modelId?.trim() || null;
    if (!id) return null;
    if (dto.model === 'AUTO') throw new BadRequestException('Select a provider before selecting a model');
    if (dto.model === 'GPT') {
      const status = await this.gpt.getStatus();
      if (status.status !== 'connected' || !status.sharing || !status.usageConfirmed)
        throw new BadRequestException('ChatGPT inference is not enabled');
      if ((await this.gpt.listModels()).some(item => item.slug === id)) return id;
    }
    if (dto.model === 'GEMINI' && (await this.gemini.eligibleModels()).some(item => item.id === id)) return id;
    throw new BadRequestException('Selected model is unavailable or not eligible');
  }

  async updateModel(id: string, dto: UpdateAgentModelDto) {
    await this.findOne(id);
    const modelId = await this.validateModel(dto);
    return this.db.agent.update({ where: { id }, data: { model: dto.model, modelId } });
  }

  async create(dto: CreateAgentDto) {
    const modelId = await this.validateModel(dto);
    return this.db.agent.create({
      data: {
        name: dto.name.trim(),
        description: dto.description.trim(),
        department: dto.department.trim(),
        responsibilities: dto.responsibilities,
        systemPrompt: dto.systemPrompt.trim(),
        model: dto.model,
        modelId,
      },
    });
  }

  importLegacy(dto: ImportAgentDto) {
    const importHash = createHash('sha256')
      .update(
        JSON.stringify([
          dto.legacyKey,
          dto.name,
          dto.description,
          dto.department,
          dto.responsibilities,
          dto.systemPrompt,
          dto.model,
          dto.history.map(({ prompt, savedAt }) => [prompt, savedAt]),
        ]),
      )
      .digest('hex');
    return this.db.$transaction(async (tx) => {
      // Serialize retries across browser tabs and server processes.
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(2511601)`;
      const previous = await tx.agent.findUnique({
        where: { legacyKey: dto.legacyKey },
      });
      if (previous) {
        if (previous.legacyImportHash !== importHash)
          throw new ConflictException(
            'A different backup has already been imported for this agent',
          );
        return previous;
      }

      const custom = /^custom-[0-9a-f-]{36}$/.test(dto.legacyKey);
      const agent = custom
        ? null
        : await tx.agent.findUnique({
            where: { catalogKey: dto.legacyKey },
          });
      if (!custom && !agent)
        throw new NotFoundException('Catalog agent not found');
      const history = [...dto.history].reverse().map(({ prompt, savedAt }) => ({
        prompt,
        archivedAt: new Date(savedAt),
      }));
      if (agent) {
        const updated = await tx.agent.updateMany({
          where: { id: agent.id, promptRevision: agent.promptRevision },
          data: {
            legacyKey: dto.legacyKey,
            legacyImportHash: importHash,
            systemPrompt: dto.systemPrompt,
            model: dto.model,
            modelId: null,
            promptRevision: { increment: history.length + 1 },
          },
        });
        if (updated.count !== 1)
          throw new ConflictException('Concurrent prompt update detected');
        history.unshift({ prompt: agent.systemPrompt, archivedAt: new Date() });
        await tx.promptVersion.createMany({
          data: history.map((version, i) => ({
            ...version,
            agentId: agent.id,
            revision: agent.promptRevision + i,
          })),
        });
        return tx.agent.findUniqueOrThrow({ where: { id: agent.id } });
      }

      return tx.agent.create({
        data: {
          legacyKey: dto.legacyKey,
          legacyImportHash: importHash,
          name: dto.name,
          description: dto.description,
          department: dto.department,
          responsibilities: dto.responsibilities,
          systemPrompt: dto.systemPrompt,
          model: dto.model,
          modelId: dto.modelId ?? null,
          promptRevision: history.length + 1,
          promptVersions: {
            create: history.map((version, i) => ({
              ...version,
              revision: i + 1,
            })),
          },
        },
      });
    });
  }

  findAll() {
    return this.db.agent.findMany({ orderBy: { createdAt: 'asc' } });
  }

  async findOne(id: string) {
    const agent = await this.db.agent.findUnique({ where: { id } });
    if (!agent) throw new NotFoundException('Agent not found');
    return agent;
  }

  async getHistory(id: string) {
    await this.findOne(id);
    return this.db.promptVersion.findMany({
      where: { agentId: id },
      orderBy: { revision: 'desc' },
    });
  }

  updatePrompt(id: string, dto: UpdatePromptDto) {
    return this.db.$transaction((tx) =>
      this.updatePromptInTransaction(tx, id, dto),
    );
  }

  async updatePromptInTransaction(
    tx: Prisma.TransactionClient,
    id: string,
    dto: UpdatePromptDto,
    preserveWhitespace = false,
  ) {
    const newPrompt = preserveWhitespace
      ? dto.systemPrompt
      : dto.systemPrompt.trim();
    const agent = await tx.agent.findUnique({ where: { id } });
    if (!agent) throw new NotFoundException('Agent not found');
    if (agent.promptRevision !== dto.expectedRevision) {
      throw new ConflictException('Prompt revision has changed');
    }
    if (
      agent.systemPrompt === newPrompt &&
      (!dto.model || dto.model === agent.model)
    )
      return agent;

    const updated = await tx.agent.updateMany({
      where: { id, promptRevision: dto.expectedRevision },
      data: {
        systemPrompt: newPrompt,
        model: dto.model ?? undefined,
        modelId: dto.model && dto.model !== agent.model ? null : undefined,
        promptRevision: { increment: 1 },
      },
    });
    if (updated.count !== 1)
      throw new ConflictException('Concurrent prompt update detected');

    await tx.promptVersion.create({
      data: {
        agentId: id,
        revision: agent.promptRevision,
        prompt: agent.systemPrompt,
      },
    });
    return tx.agent.findUniqueOrThrow({ where: { id } });
  }

  async restorePrompt(id: string, dto: RestorePromptDto) {
    await this.findOne(id);
    const version = await this.db.promptVersion.findUnique({
      where: { agentId_revision: { agentId: id, revision: dto.revision } },
    });
    if (!version) throw new NotFoundException('Prompt version not found');
    return this.db.$transaction((tx) =>
      this.updatePromptInTransaction(
        tx,
        id,
        {
          systemPrompt: version.prompt,
          expectedRevision: dto.expectedRevision,
        },
        true,
      ),
    );
  }
}
