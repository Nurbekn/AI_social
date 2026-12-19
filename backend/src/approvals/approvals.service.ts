import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { AgentsService } from '../agents/agents.service';
import { AuditService } from '../audit/audit.service';
import type { CreateApprovalDto } from './dto/create-approval.dto';

import { AutonomyService } from '../publishing/autonomy.service';
import { ATLAS_ID } from '../atlas/atlas.identity';

@Injectable()
export class ApprovalsService {
  constructor(
    private readonly db: DatabaseService,
    private readonly agents: AgentsService,
    private readonly audit: AuditService,
    private readonly autonomy: AutonomyService,
  ) {}

  create(
    dto: CreateApprovalDto,
    actor: 'owner' | 'atlas',
    sourceRequestId?: string,
    preserveWhitespace = false,
  ) {
    const prompt = preserveWhitespace
      ? dto.systemPrompt
      : dto.systemPrompt.trim();
    return this.db.$transaction(async (tx) => {
      if (sourceRequestId) {
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${sourceRequestId}), 723012654)`;
        const existing = await tx.approval.findUnique({
          where: { sourceRequestId },
        });
        if (existing) {
          if (
            existing.agentId !== dto.agentId ||
            existing.proposedPrompt !== prompt
          )
            throw new ConflictException('Request ID already used');
          return existing;
        }
      }
      const agent = await tx.agent.findUnique({ where: { id: dto.agentId } });
      if (!agent) throw new NotFoundException('Agent not found');
      if (agent.promptRevision !== dto.expectedRevision) {
        throw new ConflictException('Prompt revision has changed');
      }
      if (agent.systemPrompt === prompt) {
        throw new ConflictException('No prompt change');
      }

      const approval = await tx.approval.create({
        data: {
          action: 'agents.updatePrompt',
          sourceRequestId,
          agentId: dto.agentId,
          proposedPrompt: prompt,
          expectedRevision: dto.expectedRevision,
          reason: dto.reason.trim(),
          expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
        },
      });
      await this.audit.record(tx, {
        actor,
        action: 'approval.created',
        targetId: dto.agentId,
        approvalId: approval.id,
        details: { revision: dto.expectedRevision },
      });
      return approval;
    });
  }

  proposeResume(sourceRequestId: string) {
    return this.proposePolicy(sourceRequestId, 'publishing.resume');
  }

  async proposePolicy(
    sourceRequestId: string,
    action: 'publishing.resume' | 'publishing.updateMode',
    change?: { mode?: 'COPILOT' | 'AUTONOMOUS'; autoPublish?: boolean },
  ) {
    await this.autonomy.getPolicy();
    return this.db.$transaction(async (tx) => {
      const policy = await this.autonomy.lock(tx);
      const existing = await tx.approval.findUnique({
        where: { sourceRequestId },
      });
      if (existing) {
        if (existing.action !== action)
          throw new ConflictException('Request ID already used');
        return existing;
      }
      if (action === 'publishing.resume' && !policy.emergencyStop)
        throw new ConflictException('Emergency stop is inactive');
      const mode = change?.mode ?? policy.mode;
      const autoPublish =
        mode === 'COPILOT'
          ? false
          : (change?.autoPublish ?? policy.autoPublish);
      if (
        change?.autoPublish &&
        (mode !== 'AUTONOMOUS' ||
          policy.emergencyStop ||
          process.env.ENABLE_AUTONOMOUS_PUBLISHING !== 'true')
      )
        throw new ForbiddenException(
          'Automatic publishing is unavailable under the current policy',
        );
      if (
        action === 'publishing.updateMode' &&
        mode === policy.mode &&
        autoPublish === policy.autoPublish
      )
        throw new ConflictException('No publication policy change');
      const approval = await tx.approval.create({
        data: {
          sourceRequestId,
          action,
          agentId: ATLAS_ID,
          proposedPrompt: '',
          expectedRevision: policy.revision,
          reason:
            action === 'publishing.resume'
              ? 'Resume from emergency stop'
              : 'Change publication policy',
          payload:
            action === 'publishing.updateMode'
              ? { mode, autoPublish, dailyPostLimit: policy.dailyPostLimit }
              : undefined,
          expiresAt: new Date(Date.now() + 15 * 60_000),
        },
      });
      await this.audit.record(tx, {
        actor: 'atlas',
        action: 'approval.created',
        targetId: policy.id,
        approvalId: approval.id,
        details: { revision: policy.revision },
      });
      return approval;
    });
  }

  async findOne(id: string) {
    const approval = await this.db.approval.findUnique({ where: { id } });
    if (!approval) throw new NotFoundException('Approval not found');
    return {
      ...approval,
      status:
        approval.status === 'PENDING' && approval.expiresAt <= new Date()
          ? 'EXPIRED'
          : approval.status,
    };
  }

  async findRecent() {
    const approvals = await this.db.approval.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
    const now = Date.now();
    return approvals.map((approval) => ({
      ...approval,
      status:
        approval.status === 'PENDING' && approval.expiresAt.getTime() <= now
          ? 'EXPIRED'
          : approval.status,
    }));
  }

  approve(id: string) {
    return this.db.$transaction(async (tx) => {
      const approval = await tx.approval.findUnique({ where: { id } });
      if (!approval) throw new NotFoundException('Approval not found');
      if (
        ![
          'agents.updatePrompt',
          'publishing.resume',
          'publishing.updateMode',
        ].includes(approval.action)
      ) {
        throw new ConflictException('Unsupported approval action');
      }

      const now = new Date();
      const claimed = await tx.approval.updateMany({
        where: { id, status: 'PENDING', expiresAt: { gt: now } },
        data: { status: 'APPROVED', decidedAt: now },
      });
      if (claimed.count !== 1) {
        throw new ConflictException('Approval is no longer pending or valid');
      }

      await this.audit.record(tx, {
        actor: 'owner',
        action: 'approval.approved',
        targetId: approval.agentId,
        approvalId: id,
        details: {},
      });
      if (approval.action === 'publishing.resume') {
        await this.autonomy.resumeInTransaction(tx, approval.expectedRevision);
      } else if (approval.action === 'publishing.updateMode') {
        const payload = approval.payload;
        if (
          !payload ||
          typeof payload !== 'object' ||
          Array.isArray(payload) ||
          (payload.mode !== 'COPILOT' && payload.mode !== 'AUTONOMOUS') ||
          typeof payload.autoPublish !== 'boolean' ||
          typeof payload.dailyPostLimit !== 'number' ||
          !Number.isSafeInteger(payload.dailyPostLimit) ||
          payload.dailyPostLimit < 1 ||
          payload.dailyPostLimit > 10
        )
          throw new ConflictException('Invalid publication policy proposal');
        await this.autonomy.updateModeInTransaction(
          tx,
          payload.mode,
          approval.expectedRevision,
          payload.dailyPostLimit,
          payload.autoPublish,
        );
      } else {
        const agent = await this.agents.updatePromptInTransaction(
          tx,
          approval.agentId,
          {
            systemPrompt: approval.proposedPrompt,
            expectedRevision: approval.expectedRevision,
          },
          true,
        );
        await this.audit.record(tx, {
          actor: 'system',
          action: 'agents.updatePrompt.executed',
          targetId: agent.id,
          approvalId: id,
          details: {
            previousRevision: approval.expectedRevision,
            newRevision: agent.promptRevision,
          },
        });
      }
      return tx.approval.update({
        where: { id },
        data: { status: 'EXECUTED', executedAt: new Date() },
      });
    });
  }

  reject(id: string) {
    return this.db.$transaction(async (tx) => {
      const approval = await tx.approval.findUnique({ where: { id } });
      if (!approval) throw new NotFoundException('Approval not found');

      const now = new Date();
      const result = await tx.approval.updateMany({
        where: { id, status: 'PENDING', expiresAt: { gt: now } },
        data: { status: 'REJECTED', decidedAt: now },
      });
      if (result.count !== 1) {
        throw new ConflictException('Approval is no longer pending or valid');
      }
      await this.audit.record(tx, {
        actor: 'owner',
        action: 'approval.rejected',
        targetId: approval.agentId,
        approvalId: id,
        details: {},
      });
      return tx.approval.findUniqueOrThrow({ where: { id } });
    });
  }
}
