export type PublicationPlatform = 'telegram' | 'instagram';

export type DeliveryResult =
  | { status: 'PUBLISHED'; externalId: string }
  | { status: 'FAILED' | 'UNCERTAIN'; externalId?: string; reason: string };

export class TelegramDeliveryRejected extends Error {}
