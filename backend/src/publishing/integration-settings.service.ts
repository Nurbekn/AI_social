import { Injectable, ConflictException, BadRequestException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { TelegramService } from './telegram.service';
import { InstagramService } from './instagram.service';
import { AutonomyService } from './autonomy.service';
import { getConfiguredTarget, type IntegrationPlatform } from './integration-targets';

function parseTelegramChannel(input: string): string {
  const value = input.trim();

  // Preserve support for the existing numeric channel ID format.
  if (/^-100\d{1,17}$/.test(value)) return value;

  const privateLink = value.match(
    /^(?:https:\/\/)?t\.me\/c\/(\d{1,12})\/\d+\/?(?:\?.*)?$/i,
  );
  if (privateLink) {
    const id = Number(privateLink[1]);
    if (id > 0 && id <= 997852516352)
      return String(-(1000000000000 + id));
  }

  const username = value
    .replace(/^(?:https:\/\/)?t\.me\//i, '')
    .replace(/^@/, '')
    .replace(/\/$/, '');
  if (/^[a-zA-Z0-9_]{1,32}$/.test(username)) return `@${username}`;

  throw new BadRequestException(
    'Kanalning @username yoki post havolasini kiriting.',
  );
}

@Injectable()
export class IntegrationSettingsService {
  constructor(private readonly db: DatabaseService, private readonly telegram: TelegramService, private readonly instagram: InstagramService, private readonly autonomy: AutonomyService) {}
  async get() {
    return {
      telegram: { targetId: await getConfiguredTarget(this.db, 'telegram'), tokenConfigured: Boolean(process.env.TELEGRAM_BOT_TOKEN) },
      instagram: { targetId: await getConfiguredTarget(this.db, 'instagram'), tokenConfigured: Boolean(process.env.ZERNIO_API_KEY) },
    };
  }
  async update(platform: IntegrationPlatform, targetId: string) {
    if (platform === 'telegram') {
      const identifier = parseTelegramChannel(targetId);
      const status = await this.telegram.status(identifier).catch(() => {
        throw new BadRequestException(
          'Kanal topilmadi. Havolani tekshiring va ' +
            'botni kanalga administrator qilib qo‘shing.',
        );
      });
      if (!status.canPublish)
        throw new BadRequestException(
          'Botga kanalda post joylash huquqini bering.',
        );
      if (!/^-100\d{1,17}$/.test(status.channelId))
        throw new BadRequestException(
          'Kanal identifikatori qo‘llab-quvvatlanmaydi.',
        );
      targetId = status.channelId;
    } else {
      if (!/^[a-zA-Z0-9_-]{1,100}$/.test(targetId)) throw new BadRequestException('Invalid Instagram account ID');
      const accounts = await this.instagram.accounts();
      if (!accounts.some(account => account.id === targetId && account.active)) throw new BadRequestException('Instagram account is unavailable');
    }
    await this.autonomy.getPolicy();
    await this.db.$transaction(async tx => {
      const policy = await this.autonomy.lock(tx);
      if (policy.autoPublish) throw new ConflictException('Disable automatic publishing first');
      const current = await getConfiguredTarget(tx, platform);
      if (current === targetId) return;
      const analyticsEnabled = platform === 'telegram' ? process.env.ENABLE_TELEGRAM_AUDIENCE_METRICS : process.env.ENABLE_ZERNIO_POST_ANALYTICS;
      if (analyticsEnabled === 'true') throw new ConflictException('Disable platform analytics before changing its target');
      const active = await tx.publicationAttempt.findFirst({ where: { status: { in: ['PENDING', 'PUBLISHING'] } } });
      if (active) throw new ConflictException('Publication is currently running');
      await tx.integrationTarget.upsert({ where: { platform }, create: { platform, targetId }, update: { targetId } });
      await tx.automationPolicy.update({ where: { id: 'owner' }, data: { revision: { increment: 1 } } });
    });
    return this.get();
  }
}
