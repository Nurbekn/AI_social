import { parseWorkflowPlan, parseWorkflowReview } from './workflow-plan';

const agentId = '1075fe78-a954-4e27-a46b-71bd2a823da1';
const task = {
  key: 'research',
  agentId,
  description: 'Read evidence',
  deliverable: 'Brief',
  criteria: 'Cite supplied evidence',
  dependencies: [],
  inputRunIds: [],
  priority: 1,
};
const parse = (tasks: unknown[]) =>
  parseWorkflowPlan({ objective: 'Plan', tasks });

describe('Validated workflow structure', () => {
  it('allows independent branches and forward dependencies', () => {
    const downstream = {
      ...task,
      key: 'write',
      dependencies: ['research', 'ideas'],
    };
    expect(
      parse([downstream, task, { ...task, key: 'ideas' }]).tasks,
    ).toHaveLength(3);
  });
  it('accepts long market criteria with a bounded maximum', () => {
    const criteria = 'Cite evidence and select media based on editorial value. '.repeat(25);
    expect(parse([{ ...task, criteria }]).tasks[0].criteria).toBe(criteria.trim());
    expect(() => parse([{ ...task, criteria: 'a'.repeat(3001) }]))
      .toThrow('tasks[0].criteria must contain 1–3000 characters');
  });

  it('rejects cycles, duplicate keys, missing dependencies and extra fields', () => {
    expect(() => parse([{ ...task, dependencies: ['research'] }])).toThrow();
    expect(() => parse([task, task])).toThrow();
    expect(() => parse([{ ...task, dependencies: ['missing'] }])).toThrow();
    expect(() => parse([{ ...task, shell: 'unavailable' }])).toThrow();
    expect(() => parse([{ ...task, priority: 10 }])).toThrow();
  });
  it('accepts a bounded review decision and rejects action payloads', () => {
    expect(
      parseWorkflowReview(
        '{"decision":"revise","detail":"Cite the supplied brief."}',
      ).decision,
    ).toBe('revise');
    expect(() =>
      parseWorkflowReview(
        '{"decision":"accept","detail":"OK","action":"publish"}',
      ),
    ).toThrow();
  });
});
