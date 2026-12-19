# Context Engine

## Responsibilities
- Retrieve relevant application data.
- Minimize unnecessary model context.
- Reuse the permission-protected Tool Registry.
- Separate retrieved data from instructions.

## Initial implementation
- Agent list retrieval.
- Agent name matching.
- Explicit prompt retrieval.
- Read-only context.

## Pending
- Native function calling.
- Semantic retrieval.
- Brand DNA context.
- Long-term memory.
- Token-aware context budgets.
- Built-in agent synchronization.
- Cross-account context consent.
- Integration tests.

## Agent runtime assembly

The shared agent context assembler applies to the eight catalog agents and custom agents. Atlas keeps its existing conversation context path. A request can bind one brand and explicitly select up to three completed runs for the same agent and brand. Internal workflows can pass authorized cross-role handoffs within the same brand scope. Missing brand context stays absent. The assembler does not scan conversation history or pick a brand automatically.

The immutable policy and authorized tool descriptions precede the editable role and versioned prompt. Owner-entered preferences have their own instruction records. Brand data, workflow evidence, previous deliverables, memory content and tool observations are framed as retrieved data. Scoped memory uses bounded keyword candidates, then ranks by task overlap, freshness, agent ownership and brand scope; up to six owner-approved preferences are retained ahead of ranked knowledge. Record and per-field limits complement the retrieval budget. The default budget is 4,096, conservatively estimated from UTF-8 bytes plus per-record framing. It bounds retrieved data and accepted tool output. The active prompt and current task have separate input size limits.
