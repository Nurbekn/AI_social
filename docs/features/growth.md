# Growth Lab

Growth Lab reads confirmed publications and metric snapshots from the authenticated intelligence API. Filter by brand, platform, 7 or 30 days, topic and format. The table preserves unknown values, shows snapshot dates and sources, and uses measured values for the view bars. Audience charts group observations by account and source. The first observation is a baseline.

The system imports owner-verified Telegram and Instagram metrics for a confirmed publication, with a source reference and offset-aware observation time. Supported fields include views, reach, reactions, comments, shares, saves, video views, watch time in seconds, retention percentage and profile interactions. Owner verification is recorded as manual provenance. Legacy draft/platform measurements remain readable and are associated with a confirmed publication only where the pairing is unambiguous.

The report groups comparable observations by platform, source, age in whole days, topic, format or owner-local posting hour. It requires three measured posts per group and a positive view count with all three interaction components available. The resulting rate is mean reactions, comments and shares per 100 views. Collection coverage and freshness are separate from sample sufficiency. Observed patterns are descriptive.

Growth strategy proposals persist a measurement plan, current evidence, audience, proposed actions and review date. Owner approval installs a brand-scoped preference for future agent work and supersedes the previous approved strategy memory. Proposal history remains visible. The Growth Analyst can interpret one brand's recorded evidence on explicit request and uses the existing provider router. Prompt Studio offers a version 4 proposal for Growth Analyst and Community Manager. Active prompts retain their current revisions.

See [experiments](growth-experiments.md), [audience evidence](audience-intelligence.md), and [deployment](../../backend/README.md#task-07-growth-and-community-intelligence).


## Audience learning

Audience learning is opt-in per brand. Successfully answered public Telegram discussion messages and Instagram comments can be locally classified into a small topic taxonomy. The collector excludes DMs and credential-like text, stores only a generalized summary and hashed discussion key, checks Emergency Stop and office pause, and deduplicates by source message. Automatic summaries are not offered to Draft with Atlas. The classifier is a limited keyword heuristic and adds no AI calls.
