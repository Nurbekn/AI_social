import {
  Injectable,
  ConflictException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { ModelRouterService } from '../model-router/model-router.service';
import { OfficeService } from './office.service';
import { OwnerActionsService } from './owner-actions.service';
import { ownerTimezone } from './owner-intent';
import type { ModelPreference } from '../model-router/provider.types';
import { parseDecision } from './decision';
import type { AtlasCommandDto } from './command.dto';
import { atlasRoute } from '../model-router/agent-route';

@Injectable()
export class AtlasCommandService {
  constructor(
    private readonly db: DatabaseService,
    private readonly router: ModelRouterService,
    private readonly office: OfficeService,
    private readonly ownerActions: OwnerActionsService,
  ) {}

  executeOwner(message: string, requestId: string, model: ModelPreference) {
    return this.ownerActions.execute(message, requestId, model);
  }

  proposePrompt(dto: Parameters<OwnerActionsService['proposePrompt']>[0]) {
    return this.ownerActions.proposePrompt(dto);
  }

  async plan(dto: AtlasCommandDto) {
    const existing = await this.db.atlasActionProposal.findUnique({
      where: { requestId: dto.requestId },
    });
    if (existing) {
      if (existing.commandText !== dto.message)
        throw new ConflictException('Request ID already used');
      return { type: 'PROPOSAL', proposal: existing };
    }
    const now = new Date().toISOString();
    const result = await this.router.generate({
      ...await atlasRoute(this.db, dto.model),
      task: 'chat',
      jsonOutput: true,
      maxOutputTokens: 1024,
      messages: [
        {
          role: 'system',
          content: `You are Atlas, the director of AI OS.
Current UTC time: ${now}
Owner timezone: ${ownerTimezone()}.
Available actions: chat, list_agents, list_drafts, list_jobs, list_brands, publication_history, check_inbox, schedule_research, unsupported.
Return only JSON: {"action":"chat","reply":"Reply in the owner's language","runAt":null}
Rules:
- Select at most one action.
- Never invent execution results or grant yourself permissions.
- Use schedule_research only for an explicit request to schedule research collection.
- For scheduling, return an ISO 8601 time with an explicit timezone.
- If date or time is unclear, ask for clarification using chat.
- If an action is unavailable, use unsupported.
- Do not claim a proposal has been executed.`,
        },
        { role: 'user', content: dto.message },
      ],
    });
    if (result.status !== 'success')
      throw new ServiceUnavailableException(
        'Model unavailable or quota blocked',
      );
    let decision: ReturnType<typeof parseDecision>;
    try {
      decision = parseDecision(result.text);
    } catch {
      throw new ServiceUnavailableException('Invalid model decision');
    }
    switch (decision.action) {
      case 'chat':
        return { type: 'CHAT', reply: decision.reply };
      case 'list_agents':
        return {
          type: 'RESULT',
          reply: 'Agentlar ro‘yxati:',
          data: await this.db.agent.findMany({
            select: { id: true, name: true, status: true, model: true },
            take: 50,
          }),
        };
      case 'list_drafts':
        return {
          type: 'RESULT',
          reply: 'Saqlangan post qoralamalari:',
          data: await this.db.contentDraft.findMany({
            select: {
              id: true,
              topic: true,
              brand: true,
              revision: true,
              createdAt: true,
            },
            orderBy: { createdAt: 'desc' },
            take: 20,
          }),
        };
      case 'list_jobs':
        return {
          type: 'RESULT',
          reply: 'Vazifalar ro‘yxati:',
          data: await this.db.scheduledJob.findMany({
            orderBy: { runAt: 'asc' },
            take: 50,
          }),
        };
      case 'list_brands':
        return {
          type: 'RESULT',
          reply: 'Brand profillari:',
          data: await this.db.brandProfile.findMany({ take: 20 }),
        };
      case 'publication_history':
        return {
          type: 'RESULT',
          reply: 'Nashr tarixi:',
          data: await this.db.publication.findMany({
            orderBy: { createdAt: 'desc' },
            take: 30,
          }),
        };
      case 'check_inbox':
        return {
          type: 'RESULT',
          reply: 'E’tibor talab qiladigan vazifalar:',
          data: await this.office.inbox(),
        };
      case 'schedule_research': {
        const proposal = await this.db.atlasActionProposal.upsert({
          where: { requestId: dto.requestId },
          update: {},
          create: {
            requestId: dto.requestId,
            commandText: dto.message,
            action: 'schedule_research',
            runAt: new Date(decision.runAt!),
            expiresAt: new Date(Date.now() + 15 * 60000),
          },
        });
        if (proposal.commandText !== dto.message)
          throw new ConflictException('Request ID conflict');
        return {
          type: 'PROPOSAL',
          reply: 'Tadqiqot rejasini tasdiqlang.',
          proposal,
        };
      }
      default:
        return {
          type: 'UNSUPPORTED',
          reply: 'Bu amal hali Atlas buyruqlariga ulanmagan.',
        };
    }
  }

  async confirm(id: string) {
    return this.db.$transaction(async (tx) => {
      const proposal = await tx.atlasActionProposal.findUniqueOrThrow({
        where: { id },
      });
      if (proposal.status === 'EXECUTED') return proposal;
      const now = new Date();
      const claimed = await tx.atlasActionProposal.updateMany({
        where: {
          id,
          action: 'schedule_research',
          status: 'PENDING',
          expiresAt: { gt: now },
          runAt: { gt: now },
        },
        data: { status: 'EXECUTED' },
      });
      if (claimed.count !== 1)
        throw new ConflictException('Proposal expired or unavailable');
      const job = await tx.scheduledJob.create({
        data: { kind: 'research', runAt: proposal.runAt, autoRun: true },
      });
      return tx.atlasActionProposal.update({
        where: { id },
        data: { jobId: job.id },
      });
    });
  }

  async cancel(id: string) {
    const result = await this.db.atlasActionProposal.updateMany({
      where: { id, status: 'PENDING' },
      data: { status: 'CANCELLED' },
    });
    if (result.count !== 1) throw new ConflictException('Proposal unavailable');
    return { status: 'CANCELLED' };
  }
}
