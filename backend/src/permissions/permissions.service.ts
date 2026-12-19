import { Injectable, ForbiddenException } from '@nestjs/common';

export type PermissionDecision = 'allow' | 'approval_required' | 'deny';

@Injectable()
export class PermissionsService {
  private readonly policies = new Map<string, PermissionDecision>([
    ['agents.list', 'allow'],
    ['agents.get', 'allow'],
    ['agents.getPrompt', 'allow'],
  ]);

  decide(toolName: string): PermissionDecision {
    return this.policies.get(toolName) ?? 'deny';
  }

  assertAllowed(toolName: string): void {
    if (this.decide(toolName) !== 'allow') {
      throw new ForbiddenException('Tool execution is not permitted');
    }
  }
}
