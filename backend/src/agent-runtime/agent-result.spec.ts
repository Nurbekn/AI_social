import { parseAgentReply } from './agent-result';
import { baselineRole } from './roles';

describe('structured agent results', () => {
  const result = {
    summary: 'Evidence brief',
    deliverable: 'A useful finding',
    evidence: ['source-1'],
    assumptions: [],
    uncertainties: ['Sample size unavailable'],
    qualityChecks: { source_integrity: 'pass' },
    blockers: [],
    nextAction: null,
  };

  it('requires the catalog role check and verified context references', () => {
    const sources = new Set(['source-1']);
    const research = baselineRole('research')!;
    const growth = baselineRole('growth-analyst')!;
    expect(
      parseAgentReply(JSON.stringify(result), research.check, sources),
    ).toMatchObject({ kind: 'final' });
    expect(() =>
      parseAgentReply(JSON.stringify(result), growth.check, sources),
    ).toThrow();
    expect(() =>
      parseAgentReply(JSON.stringify(result), research.check, new Set()),
    ).toThrow();
  });

  it('serializes a structured editorial deliverable only for a structured task', () => {
    const sources = new Set(['source-1']);
    const draft = { hook: 'A useful headline', body: 'Draft text', sourceIds: ['source-1'] };
    const raw = JSON.stringify({ ...result, deliverable: draft });
    expect(() => parseAgentReply(raw, 'source_integrity', sources)).toThrow();
    expect(parseAgentReply(raw, 'source_integrity', sources, false, sources, true))
      .toMatchObject({ kind: 'final', result: { deliverable: JSON.stringify(draft) } });
  });

  it('rejects mixed tool and final responses and invalid quality claims', () => {
    const encode = (change: object) => JSON.stringify({ ...result, ...change });
    const sources = new Set(['source-1']);
    expect(() =>
      parseAgentReply(
        encode({ tool: 'agents.get', arguments: {} }),
        'source_integrity',
        sources,
      ),
    ).toThrow();
    expect(() =>
      parseAgentReply(
        encode({ qualityChecks: { source_integrity: true } }),
        'source_integrity',
        sources,
      ),
    ).toThrow();
  });

  it('allows an explicit blocker without a fabricated deliverable', () => {
    const blocked = {
      ...result,
      deliverable: '',
      blockers: ['No source found'],
    };
    expect(
      parseAgentReply(
        JSON.stringify(blocked),
        'source_integrity',
        new Set(['source-1']),
      ),
    ).toMatchObject({
      kind: 'final',
      result: { blockers: ['No source found'] },
    });
  });
});

describe('Evidence-backed research findings', () => {
  it('rejects unknown or uncited IDs embedded in structured factual claims', () => {
    const base = {
      summary: 'Recorded observation',
      deliverable: 'A release was logged',
      evidence: ['source-1'],
      assumptions: [],
      uncertainties: [],
      qualityChecks: { source_integrity: 'pass' },
      blockers: [],
      nextAction: null,
    };
    const research = {
      findings: [{ claim: 'A release was logged', sourceIds: ['source-1'] }],
      limitations: ['Source excerpt only'],
    };
    expect(
      parseAgentReply(
        JSON.stringify({ ...base, research }),
        'source_integrity',
        new Set(['source-1']),
        true,
      ).kind,
    ).toBe('final');
    expect(() =>
      parseAgentReply(
        JSON.stringify({ ...base, evidence: [], research }),
        'source_integrity',
        new Set(['source-1']),
        true,
      ),
    ).toThrow();
    expect(() =>
      parseAgentReply(
        JSON.stringify({ ...base, research }),
        'source_integrity',
        new Set(['source-1']),
        true,
        new Set(),
      ),
    ).toThrow('Invalid research findings');
    research.findings[0].sourceIds = ['fabricated'];
    expect(() =>
      parseAgentReply(
        JSON.stringify({ ...base, research }),
        'source_integrity',
        new Set(['source-1']),
        true,
      ),
    ).toThrow();
  });
});
