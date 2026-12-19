function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown, max: number): value is string {
  return (
    typeof value === 'string' && value.length <= max && value.trim().length > 0
  );
}

function strings(value: unknown): value is string[] {
  return (
    Array.isArray(value) &&
    value.length <= 16 &&
    value.every((item) => text(item, 700))
  );
}

export function parseAgentReply(
  raw: string,
  check: string,
  references: ReadonlySet<string>,
  structuredResearch = false,
  researchReferences: ReadonlySet<string> = references,
  structuredDeliverable = false,
) {
  if (raw.length > 24000) throw new Error('Agent reply too large');
  const value: unknown = JSON.parse(raw);
  if (!record(value)) throw new Error('Expected a JSON object');
  if ('tool' in value) {
    if (
      Object.keys(value).length !== 2 ||
      !text(value.tool, 100) ||
      !record(value.arguments)
    )
      throw new Error('Invalid tool request');
    return {
      kind: 'tool' as const,
      name: value.tool,
      arguments: value.arguments,
    };
  }

  const {
    summary,
    deliverable: suppliedDeliverable,
    evidence,
    assumptions,
    uncertainties,
    qualityChecks,
    blockers,
    nextAction,
    handoff,
  } = value;
  const deliverable = structuredDeliverable && record(suppliedDeliverable)
    ? JSON.stringify(suppliedDeliverable)
    : suppliedDeliverable;
  if (!strings(evidence) || evidence.some(id => !references.has(id)))
    throw new Error('Evidence must be an array of supplied reference IDs');
  if (!record(qualityChecks) || Object.keys(qualityChecks).length !== 1 || !Object.hasOwn(qualityChecks, check))
    throw new Error('Quality checks must contain the exact assigned check');
  if (
    !text(summary, 1200) ||
    typeof deliverable !== 'string' ||
    deliverable.length > 16000 ||
    !strings(assumptions) ||
    !strings(uncertainties) ||
    !strings(blockers) ||
    (!deliverable.trim() && !blockers.length) ||
    (nextAction !== null && !text(nextAction, 700)) ||
    (handoff !== undefined && !text(handoff, 700))
  )
    throw new Error('Result fields must match the JSON contract, including string deliverable and required arrays');
  const quality = qualityChecks[check];
  if (quality !== 'pass' && quality !== 'fail' && quality !== 'not_applicable')
    throw new Error('Invalid role quality check');

  const research = value.research;
  if (structuredResearch || research !== undefined) {
    if (
      !record(research) ||
      !Array.isArray(research.findings) ||
      research.findings.length > 10 ||
      !strings(research.limitations) ||
      (structuredResearch &&
        (!research.limitations.length ||
          (!blockers.length && !research.findings.length))) ||
      research.findings.some(
        (item: unknown) =>
          !record(item) ||
          !text(item.claim, 700) ||
          !strings(item.sourceIds) ||
          !item.sourceIds.length ||
          item.sourceIds.some(
            (id) =>
              !references.has(id) ||
              (structuredResearch &&
                (!researchReferences.has(id) || !evidence.includes(id))),
          ),
      )
    )
      throw new Error('Invalid research findings');
  }

  return {
    kind: 'final' as const,
    result: {
      summary,
      deliverable,
      evidence,
      assumptions,
      uncertainties,
      blockers,
      nextAction,
      qualityChecks: { [check]: quality },
      ...(research === undefined
        ? {}
        : {
            research: research as {
              findings: { claim: string; sourceIds: string[] }[];
              limitations: string[];
            },
          }),
      ...(handoff === undefined ? {} : { handoff }),
    },
  };
}

export function agentResponseSchema(check: string, research: boolean, deliverableSchema?: object) {
  const text = { type: 'string' };
  const strings = { type: 'array', items: text };
  const properties = {
    summary: text,
    deliverable: deliverableSchema
      ? { anyOf: [deliverableSchema, { type: 'string', enum: [''] }] }
      : { ...text, description: 'A string, including when the requested deliverable is serialized JSON.' },
    evidence: strings,
    assumptions: strings,
    uncertainties: strings,
    qualityChecks: {
      type: 'object',
      properties: { [check]: { type: 'string', enum: ['pass', 'fail', 'not_applicable'] } },
      required: [check],
      additionalProperties: false,
    },
    blockers: strings,
    nextAction: { type: ['string', 'null'] },
    ...(research ? {
      research: {
        type: 'object',
        properties: {
          findings: {
            type: 'array',
            items: {
              type: 'object',
              properties: { claim: text, sourceIds: strings },
              required: ['claim', 'sourceIds'],
            },
          },
          limitations: strings,
        },
        required: ['findings', 'limitations'],
      },
    } : {}),
  };
  return {
    anyOf: [
      { type: 'object', properties: { ...properties, handoff: text }, required: Object.keys(properties) },
      {
        type: 'object',
        properties: { tool: text, arguments: { type: 'object' } },
        required: ['tool', 'arguments'],
        additionalProperties: false,
      },
    ],
  };
}
