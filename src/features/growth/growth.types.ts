export type GrowthPlatform = 'telegram' | 'instagram';
export type GrowthPeriod = 7 | 30 | 90;

export interface PostPerformance {
  id: string;
  draftId: string;
  title: string;
  platform: GrowthPlatform;
  format: string;
  publishedAt: string;
  liveUrl?: string | null;
  metricId: string | null;
  capturedAt: string | null;
  source: string | null;
  views: number | null;
  reactions: number | null;
  comments: number | null;
  shares: number | null;
  reach: number | null;
  saves: number | null;
  videoViews: number | null;
  watchSeconds: number | null;
  retentionPercent: number | null;
  profileInteractions: number | null;
}

export interface GrowthExperiment {
  id: string;
  title: string;
  hypothesis: string;
  status: string;
  variants: string[];
  assignments: Record<string, string>;
  result: { conclusion: string; variants: { variant: string; sample: number; mean: number | null }[] } | null;
}

export interface GrowthReport {
  period: GrowthPeriod;
  posts: PostPerformance[];
  experiments: GrowthExperiment[];
  strategies: { id: string; status: string; reviewAt: string; proposal: { objective: string; actions: string[]; measurement: string; uncertainty: string } }[];
  audience: { id: string; account: string; followers: number; capturedAt: string; source: string }[];
  freshness: 'missing' | 'stale' | 'recent';
  measuredPosts: number;
  lastSyncedAt?: string | null;
  timezone: string;
  cohorts: { platform: string; source: string; ageDay: number; dimension: string; label: string; sample: number; interactionsPer100Views: number }[];
}

export interface GrowthSyncResult {
  syncedAt: string;
  telegram: {
    channel: string | null;
    subscribers: number | null;
    postsChecked: number;
    postsUpdated: number;
    warning?: string;
  };
  instagram: {
    reelsBackfilled: number;
    postsChecked: number;
    postsUpdated: number;
    warning?: string;
  };
}

export interface CommunityOverview {
  policy: string;
  audienceLearning: boolean;
  sampleSize: number;
  windowDays: number;
  automaticSignals: number;
  signals: { id: string; topic: string; category: string; summary: string; status: string; platform: string; source: string }[];
  topics: { topic: string; platform: string; sample: number; discussions: number; confidence: string }[];
  replies: { id: string; status: string; reply: string }[];
}
