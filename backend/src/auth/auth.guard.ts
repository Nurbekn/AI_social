import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';

import { checkMediaAccess } from '../studio/media-access';
import { IS_PUBLIC_KEY } from './public.decorator';

@Injectable()
export class AuthGuard implements CanActivate {
  private readonly ownerToken: Buffer;

  constructor(
    config: ConfigService,
    private readonly reflector: Reflector,
  ) {
    const token = config.getOrThrow<string>('OWNER_API_TOKEN');

    if (!/^[a-f0-9]{64}$/.test(token)) {
      throw new Error('Invalid OWNER_API_TOKEN');
    }

    this.ownerToken = Buffer.from(token, 'hex');
  }

  canActivate(context: ExecutionContext): boolean {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<Request>();
    const port = Number(process.env.PORT ?? 3000);
    const localHost = `127.0.0.1:${port}`;

    const isLocalOwner =
      process.env.AIOS_LOCAL_OWNER === 'true' &&
      Boolean(process.env.AIOS_WEB_FRONTEND) &&
      request.socket.remoteAddress === '127.0.0.1' &&
      request.headers.host === localHost &&
      request.headers['sec-fetch-site'] === 'same-origin' &&
      (!request.headers.origin ||
        request.headers.origin === `http://${localHost}`);

    if (isLocalOwner) return true;
    if (
      (request.method === 'GET' || request.method === 'HEAD') &&
      checkMediaAccess(
        this.ownerToken,
        request.path,
        request.headers.cookie ?? '',
      )
    )
      return true;
    const authorization = request.headers.authorization ?? '';
    const match = /^Bearer ([a-f0-9]{64})$/.exec(authorization);

    if (!match) {
      throw new UnauthorizedException('Authentication required');
    }

    const providedToken = Buffer.from(match[1], 'hex');

    if (!timingSafeEqual(this.ownerToken, providedToken)) {
      throw new UnauthorizedException('Invalid credentials');
    }

    return true;
  }
}
