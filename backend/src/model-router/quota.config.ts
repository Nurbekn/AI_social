export const quotaConfig = {
  strategy: 'subscription-first',

  ownerReservePercent: 50,
  automationBudgetPercent: 50,

  allowPaidFallback: false,
  allowExtraCredits: false,

  unknownFundingPolicy: 'deny',
  exhaustedQuotaPolicy: 'defer',

  fallbackEnabled: true,
} as const;
