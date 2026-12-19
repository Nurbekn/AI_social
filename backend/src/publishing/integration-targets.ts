import type { Prisma } from '../generated/prisma/client';
export type IntegrationPlatform = 'telegram' | 'instagram';
export type TargetReader = Pick<Prisma.TransactionClient, 'integrationTarget'>;
export async function getConfiguredTarget(db: TargetReader, platform: IntegrationPlatform): Promise<string | null> {
  const saved = await db.integrationTarget.findUnique({ where: { platform } });
  if (saved) return saved.targetId;
  const fallback = platform === 'telegram' ? process.env.TELEGRAM_CHANNEL_ID : process.env.ZERNIO_INSTAGRAM_ACCOUNT_ID;
  return fallback || null;
}
