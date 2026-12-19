import { createHash } from 'node:crypto';
import type { DatabaseService } from '../database/database.service';
import { detectAudienceTopic } from './audience-topic';
type Platform = 'telegram' | 'instagram';
function hash(value: string) { return createHash('sha256').update(value).digest('hex'); }
export async function recordAudienceQuestion(db: DatabaseService, platform: Platform, id: string) {
  const item = platform === 'telegram'
    ? await db.telegramCommunityMessage.findFirst({ where: { id, scope: 'discussion', status: 'SENT' }, select: { brandId: true, chatId: true, text: true, receivedAt: true } })
    : await db.instagramCommunityReply.findFirst({ where: { id, status: 'SENT' }, select: { brandId: true, postId: true, accountId: true, text: true, receivedAt: true } });
  if (!item) return false;
  const policy = await db.communityPolicy.findUnique({ where: { brandId: item.brandId } });
  if (!policy?.audienceLearning) return false;
  const [automation, office] = await Promise.all([db.automationPolicy.findUnique({ where: { id: 'owner' } }), db.brandOffice.findUnique({ where: { brandId: item.brandId } })]);
  if (automation?.emergencyStop || automation?.officePaused || office?.paused) return false;
  const signal = detectAudienceTopic(item.text);
  if (!signal) return false;
  const discussion = hash('chatId' in item ? item.chatId : `${item.accountId}:${item.postId}`);
  const scope = { brandId: item.brandId, platform, discussion, externalId: `auto:${id}` };
  await db.communitySignal.upsert({ where: { brandId_platform_discussion_externalId: scope }, update: {}, create: { ...scope, ...signal, source: 'community-agent', occurredAt: item.receivedAt } });
  return true;
}
