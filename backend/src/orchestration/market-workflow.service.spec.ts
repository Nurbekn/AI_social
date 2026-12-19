jest.mock('../database/database.service', () => ({ DatabaseService: class DatabaseService {} }));
jest.mock('../research/trend.service', () => ({ TrendService: class TrendService {} }));
jest.mock('../research/research-intelligence.service', () => ({
  ResearchIntelligenceService: class ResearchIntelligenceService {},
}));

import { parseOpportunities } from './market-workflow.service';

describe('Market opportunity validation', () => {
  const today = '2026-12-18';
  const parse = (items: unknown[]) => parseOpportunities(JSON.stringify(items), ['source'], 3, today);
  const opportunity = {
    topic: 'Upgrade guidance', rationale: 'A release was published',
    audience: 'Software developers', platform: 'telegram', format: 'text',
    angle: 'Steps for reviewing an upgrade', evidenceIds: ['source'],
    startDate: today, endDate: '2026-12-19', risks: [],
  };

  it('allows a reviewed run to abstain when evidence is too thin', () => {
    expect(parse([])).toEqual([]);
  });

  it('requires unique snapshot references', () => {
    expect(parse([opportunity])).toHaveLength(1);
    expect(() => parse([{ ...opportunity, evidenceIds: ['source', 'source'] }])).toThrow();
    expect(() => parse([{ ...opportunity, evidenceIds: ['unknown'] }])).toThrow();
  });
});
