import { ForbiddenException } from '@nestjs/common';
import { PermissionsService } from './permissions.service';

describe('PermissionsService', () => {
  const service = new PermissionsService();

  it('allows registered read tools', () => {
    expect(service.decide('agents.list')).toBe('allow');
    expect(service.decide('agents.get')).toBe('allow');
    expect(service.decide('agents.getPrompt')).toBe('allow');
  });

  it('denies unknown tools', () => {
    expect(service.decide('unknown.tool')).toBe('deny');
  });

  it('denies unregistered write tools', () => {
    expect(() => service.assertAllowed('agents.updatePrompt')).toThrow(
      ForbiddenException,
    );
  });

  it('prevents permission escalation', () => {
    expect(() => service.assertAllowed('permissions.expand')).toThrow(
      ForbiddenException,
    );
  });
});
