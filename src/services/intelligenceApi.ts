import { apiRequest } from './apiClient';

export interface MarketEvidence {
  id: string;
  url: string;
  title: string;
  source?: string;
  publishedAt?: string | null;
  collectedAt?: string;
}

export interface MarketTrend {
  id: string;
  title: string;
  summary: string;
  category: string;
  score: number;
  breakdown: Record<string, number>;
  matchedKeywords: string[];
  sourceCount: number;
  collectedAt: string;
  eventDate?: string | null;
  stale: boolean;
  evidence: MarketEvidence[];
}

export interface MarketOpportunity {
  id: string;
  topic: string;
  rationale: string;
  audience: string;
  platform: string;
  format: string;
  angle: string;
  startDate: string;
  endDate: string;
  timezone: string;
  risks: string[];
  evidence: MarketEvidence[];
}

export interface MarketSource {
  id: string;
  name: string;
  url: string;
  adapter: string;
  category: string;
  enabled: boolean;
  status: string;
  validatedAt: string | null;
  lastSuccessAt: string | null;
  nextAttemptAt: string | null;
  error: string | null;
}

export interface MarketDashboard {
  brands: { id: string; name: string; revision: number }[];
  ranked: MarketTrend[];
  local: MarketTrend[];
  opportunities: MarketOpportunity[];
  sources: MarketSource[];
  competitors: {
    id: string; name: string; status: string; lastSuccessAt: string | null;
    observedItems: number; observedLast30Days: number; topics: [string, number][];
    evidence: MarketEvidence[]; limitation: string; uncoveredBrandTopics: string[] | null;
    observedFormats: { entriesWithMediaReferences: number; entriesWithoutMediaReferences: number };
  }[];
  audience: {
    publishedPosts: number; postsWithUsableMetrics: number; confidence: string; minimumPerSegment: number;
    segments: { platform: string; dimension: string; label: string; posts: number; engagementRate: number | null }[];
    feedback: { text: string; count: number }[]; limitation: string;
  } | null;
  jobs: { id: string; status: string; runAt: string; summary: string | null; repeatDailyTimezone: string | null }[];
  workflows: { id: string; objective: string; tasks: { key: string; status: string; detail?: string | null }[] }[];
  search: { status: string; detail: string };
  timezone: string;
}

export function getIntelligence(brandId: string, signal?: AbortSignal) {
  return apiRequest<MarketDashboard>(
    `/api/research/market${brandId ? `?brandId=${encodeURIComponent(brandId)}` : ''}`,
    'GET', 30000, undefined, 'json', signal,
  );
}

export function updateResearchSource(id: string, action: 'validate' | 'enable' | 'disable') {
  return apiRequest<{ status?: string; detail?: string }>(`/api/research/sources/${encodeURIComponent(id)}/${action}`, 'POST');
}

export function collectResearch() {
  return apiRequest<Array<{ source: string; status: string; newItems: number; detail?: string }>>(
    '/api/research/collect',
    'POST',
    90000,
  );
}

export function createBrandProfile(input: {
  name: string; audience: string; tone: string; language: string; keywords: string[]; rules: string;
}) {
  return apiRequest<{ id: string; name: string }>('/api/editorial/brands', 'POST', 30000, input);
}

export type ResearchCategory = 'INDUSTRY' | 'COMPETITOR' | 'LOCAL' | 'EVERGREEN';
export type ResearchSourceInput = {
  name: string; url: string; adapter: 'RSS' | 'PAGE' | 'GITHUB_RELEASES';
  category: ResearchCategory; language?: string; region?: string; freshnessHours?: number;
};
export type ResearchSourceSettings = Pick<ResearchSourceInput, 'name' | 'freshnessHours'> & { language?: string | null; region?: string | null };
export type ResearchSource = ResearchSourceInput & {
  id: string; enabled: boolean; status: string; validatedAt: string | null; error: string | null;
};

export const researchSourcesApi = {
  list: (signal?: AbortSignal) => apiRequest<ResearchSource[]>('/api/research/sources', 'GET', 15000, undefined, 'json', signal),
  add: (input: ResearchSourceInput) => apiRequest<ResearchSource>('/api/research/sources', 'POST', 15000, input),
  update: (id: string, input: ResearchSourceSettings) => apiRequest<ResearchSource>(`/api/research/sources/${id}`, 'PATCH', 15000, input),
};
