import { Injectable } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import type { Prisma } from '../generated/prisma/client';

interface AuditEvent {
  actor: 'owner' | 'atlas' | 'system';
  action: string;
  targetId: string;
  approvalId?: string;
  details: Prisma.InputJsonObject;
}

@Injectable()
export class AuditService {
  constructor(private readonly db: DatabaseService) {}

  record(tx: Prisma.TransactionClient, event: AuditEvent) {
    return tx.auditLog.create({ data: event });
  }

  findRecent() {
    return this.db.auditLog.findMany({
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}
