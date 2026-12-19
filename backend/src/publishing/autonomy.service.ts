import {
  ConflictException,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { AuditService } from '../audit/audit.service';
import { DatabaseService } from '../database/database.service';
import type { AutomationPolicy, Prisma } from '../generated/prisma/client';

@Injectable()
export class AutonomyService {
  constructor(
    private readonly db: DatabaseService,
    private readonly audit: AuditService,
  ) {}

  getPolicy() {
    return this.db.automationPolicy.upsert({
      where: { id: 'owner' },
      update: {},
      create: { id: 'owner' },
    });
  }

  // All policy changes and publication gates serialize on this row.
  async lock(tx: Prisma.TransactionClient) {
    const [policy] = await tx.$queryRaw<AutomationPolicy[]>`
      SELECT * FROM "AutomationPolicy" WHERE id = 'owner' FOR UPDATE
    `;
    if (!policy) throw new Error('Publication policy was not initialized');
    return policy;
  }

  async assertAutomaticWindow(tx: Prisma.TransactionClient, at: Date) {
    const blocked = await tx.publicationBlackout.findFirst({
      where: { startsAt: { lte: at }, endsAt: { gt: at } },
    });
    if (blocked)
      throw new ForbiddenException(
        'Automatic publishing paused for this time window',
      );
  }

  async updateMode(
    mode: 'COPILOT' | 'AUTONOMOUS',
    expectedRevision: number,
    dailyPostLimit: number,
    autoPublish: boolean,
  ) {
    await this.getPolicy();
    return this.db.$transaction((tx) =>
      this.updateModeInTransaction(
        tx,
        mode,
        expectedRevision,
        dailyPostLimit,
        autoPublish,
      ),
    );
  }

  updateModeInTransaction(
    tx: Prisma.TransactionClient,
    mode: 'COPILOT' | 'AUTONOMOUS',
    expectedRevision: number,
    dailyPostLimit: number,
    autoPublish: boolean,
  ) {
    if (
      autoPublish &&
      (mode !== 'AUTONOMOUS' ||
        process.env.ENABLE_AUTONOMOUS_PUBLISHING !== 'true')
    )
      throw new ForbiddenException('Autonomous publishing unavailable');
    return this.updateInTransaction(tx, expectedRevision, {
      mode,
      dailyPostLimit,
      autoPublish,
    });
  }

  async setEmergencyStop(stopped: boolean, expectedRevision?: number) {
    if (!stopped && expectedRevision === undefined)
      throw new ConflictException('Current policy revision required to resume');
    return this.update(
      stopped ? undefined : expectedRevision,
      stopped
        ? { emergencyStop: true, autoPublish: false }
        : { emergencyStop: false },
    );
  }

  private async update(
    expectedRevision: number | undefined,
    changes: Partial<
      Pick<
        AutomationPolicy,
        'mode' | 'dailyPostLimit' | 'autoPublish' | 'emergencyStop'
      >
    >,
  ) {
    await this.getPolicy();
    return this.db.$transaction((tx) =>
      this.updateInTransaction(tx, expectedRevision, changes),
    );
  }

  resumeInTransaction(tx: Prisma.TransactionClient, expectedRevision: number) {
    return this.updateInTransaction(tx, expectedRevision, {
      emergencyStop: false,
    });
  }

  private async updateInTransaction(
    tx: Prisma.TransactionClient,
    expectedRevision: number | undefined,
    changes: Partial<
      Pick<
        AutomationPolicy,
        'mode' | 'dailyPostLimit' | 'autoPublish' | 'emergencyStop'
      >
    >,
  ) {
    const previous = await this.lock(tx);
    if (changes.autoPublish && !previous.setupCompleted)
      throw new ForbiddenException(
        'Workspace setup must be completed before automatic publishing.',
      );
    if (
      expectedRevision !== undefined &&
      previous.revision !== expectedRevision
    )
      throw new ConflictException('Policy changed');
    if (previous.emergencyStop && changes.autoPublish)
      throw new ForbiddenException('Emergency stop is active');
    if (
      Object.entries(changes).every(
        ([key, value]) => previous[key as keyof typeof changes] === value,
      )
    )
      return previous;
    const policy = await tx.automationPolicy.update({
      where: { id: 'owner' },
      data: { ...changes, revision: { increment: 1 } },
    });
    await this.audit.record(tx, {
      actor: 'owner',
      action:
        changes.emergencyStop === undefined
          ? 'publishing.policy.updated'
          : changes.emergencyStop
            ? 'publishing.emergency.stopped'
            : 'publishing.emergency.resumed',
      targetId: policy.id,
      details: { revision: policy.revision, ...changes },
    });
    return policy;
  }
}
