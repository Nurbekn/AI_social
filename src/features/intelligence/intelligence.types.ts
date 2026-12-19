export const intelligenceLabels = {
  research: "Market Research",
  trend: "Trend Radar",
  competitor: "Competitor Intelligence",
  opportunity: "Creative Opportunities",
} as const;

export type IntelligenceKind = keyof typeof intelligenceLabels;

export interface IntelligenceSource {
  title: string;
  url: string;
  publishedAt: string | null;
}

export interface IntelligenceItem {
  id: string;
  title: string;
  kind: IntelligenceKind;
  summary: string;
  recommendation: string;
  platform: "telegram" | "instagram" | "general";
  confidence: "low" | "medium" | "high";
  sources: IntelligenceSource[];
  collectedAt: string;
}
