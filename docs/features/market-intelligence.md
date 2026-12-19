# Market Intelligence Engine

The existing Research module owns deterministic collection. It stores canonical evidence in `ResearchItem` and source configuration and collection state in `ResearchSource`. Trend Radar, Research Agent, Editorial and Atlas consume the same evidence. Collection has no inference dependency.

## Atlas commands

| Request | Result |
| --- | --- |
| `Bugungi eng muhim AI yangiliklarini top` | Shows today's relevant items from stored evidence and reports broad search availability. |
| `TechTunez uchun beshta yaxshi mavzu top` or `Market intelligence for <brand ID>: <objective>` | Queues an evidence-backed editorial workflow. Brand names and IDs come from Brand DNA. Daily and weekly opportunities commands select the corresponding lookback. |
| `Raqobatchilarimizni tahlil qil` or `Analyze competitors for <brand>` | Shows observed source coverage, topic counts, last successful collection and metric limitations. |
| `O‘zbekistondagi muhim texnologiya yangiliklarini kuzat` | Schedules daily collection of sources tagged with region `UZ` at 09:00 owner-local time. |
| `Bu haftada auditoriyamiz nimaga qiziqdi?` or `Audience insights for <brand>` | Summarizes authorized publication and engagement records. A brand is requested if multiple brands are configured. |
| `Takroriy va bachkana trendlarni chiqarib tashla` | Shows clustered, filtered evidence with an explanation of the ranking. |
| `Explain opportunity <id>` | Shows the approved editorial rationale, publication window, risks and source references. |
| `Add research source <url> as rss` or `Add competitor source <url> as page` | Saves a disabled proposal for validation. Use `Validate source <id>`, then `Enable source <id>`. |
| `Schedule source <id> daily at 09:00` | Schedules an enabled source through the durable local scheduler. |
| `Show Brand DNA <brand>`, `Improve Brand DNA <brand>`, `Suggest sources for <brand>: <objective>` | Inspects the brand or drafts suggestions for the owner. Suggestions are unverified until validated. |

## Evidence and analysis

- Exact canonical URLs share a record and can retain multiple source sightings. Recent duplicate or related titles share a cluster, while distinct URLs remain eligible as evidence. Exact normalized title and summary are fingerprinted. The comparison is bounded to recent records and is heuristic.
- Source metadata supplies language, region and tags. Publication time, discovery time and the owner-entered calendar date are separate. Calendar rows store an owner-supplied public reference with retrieval status `OWNER_REFERENCE`. Atlas does not imply independent verification of those rows.
- Trend Radar filters by Brand DNA keywords, priorities, source exclusions, audience and region. Its score shows lexical relevance, geography, freshness, practical indicators and source quality. Cross-source coverage describes the retained records. It does not measure popularity or engagement. The Trend Analyst evaluates qualitative educational value, originality, expected longevity, saturation and risk.
- Competitor views show retained feed and page entries, tagged or matched topics, and dated entries observed during the last 30 days. Follower counts, reach and engagement require independent authorized metrics and are unavailable here.
- Audience summaries reuse published drafts, the latest per-platform Growth Lab snapshots and owner-provided community comments. Per-platform topic, format and local-hour groups require at least three measured posts to display a rate. Observed patterns have sample-size and collection limitations and contain no audience identity profiles.
- Brand research preferences extend the saved Brand DNA revision with purpose, region, differentiation, formats, priorities and trusted or excluded source IDs. The authenticated owner can use `PATCH /api/research/brands/:id/preferences` with an expected revision.
- Optional public-article Decisions and Embeddings enrich up to five evidence items per market workflow after setup is complete and the workspace is active. Results are cached in PostgreSQL by article content and model; embedding cache keys and comparisons keep `gemini-embedding-2` and `gemini-embedding-001` in separate vector spaces. Similarity signals related records but never deletes evidence. `ENABLE_GOOGLE_DECISIONS` and `ENABLE_GOOGLE_EMBEDDINGS` remain false by default.
- Non-topic articles are retained for editorial review instead of being dropped by the initial trend filter. Decision output is an advisory snapshot, not verification or publication approval.

## Durable editorial workflow

Atlas queues a brand-bound workflow. Its first task collects and filters configured sources and saves an evidence snapshot. Research Agent synthesizes factual claims with source IDs. Trend Analyst evaluates the opportunities, then Content Strategist produces schema-validated recommendations. Atlas reviews each output before dependents can consume it. Accepted recommendations are stored as internal `ContentOpportunity` records and shown in the Market Intelligence workspace.

The worker preserves source references and cached excerpts during quota deferral. Brand revision changes invalidate pending analysis. The save step excludes recent published-topic matches unless a cited source was published after the matching post and avoids recent repeated recommendations. Scheduled collection and opportunity generation have no publication operation. Reviewed opportunities can be sent to Atlas for [text draft preparation](editorial-intelligence.md).

## Collection schedules

Scheduled jobs use the existing lease and recurrence logic. Research is read-only at the network boundary. The scheduler may recover one expired collection attempt using source caches. Publication recovery retains its separate outcome checks. Source cooldowns, freshness windows and a four-request collection limit are enforced across workers.

See [Source adapters](market-source-adapters.md) and [backend deployment](../../backend/README.md).

## Research-to-draft verification

The strategy task receives the owner-local editorial date window explicitly. An empty opportunity list is a valid outcome when available evidence is insufficient, and duplicate evidence IDs are rejected. Structured research findings and limitations enter the Atlas review and downstream handoff with the accepted run. Model availability failures preserve a safe provider stage/status code so a saved result can be retried without rerunning the agent.
