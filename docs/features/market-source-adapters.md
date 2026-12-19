# Market source adapters

| Adapter | Actually supported |
| --- | --- |
| `RSS` | Public RSS and Atom feed URLs for news, blogs, changelogs, documentation releases and public channels that expose an authorized feed. |
| `GITHUB_RELEASES` | Public GitHub repository release Atom feed from a repository URL. |
| `PAGE` | Public HTTPS HTML or plain-text at an exact approved URL. The adapter extracts a title and a bounded text excerpt. |
| Owner calendar | Public-reference events entered through `POST /api/research/events`. Date-only values are owner-local catalog fields. |

There is no broad search provider, private content connector, headless extraction, paid search dependency or competitor engagement API. Missing feeds, blocked pages and incompatible responses are reported. The adapters do not follow links in collected content or fetch media references.

## Manage sources

Authenticated owners can propose individual sources with `POST /api/research/sources` or propose up to 12 entries with `POST /api/research/sources/batch`. Set a category, such as `COMPETITOR`, `LOCAL` or `EVERGREEN`, and optional region, language, tags and freshness hours. The source list displays last attempt, last successful retrieval, cooldown and actual state. Tuning an existing source's metadata and freshness uses `PATCH /api/research/sources/:id`.

Validation runs the actual adapter against the exact public endpoint. A successful check permits a separate owner enable action. Previous application-default feeds are enrolled as baseline sources and use the same network and parser controls on their first retrieval. Disable a source to stop collection.

## Adapter contract and network boundary

`SourceAdapter.parse` receives a bounded public response and the approved source URL. It returns titled records with original and normalized URLs, optional publication timestamps, and referenced media URLs. The transport accepts HTTPS hostnames, uses public IPv4 DNS answers, connects only to a vetted IP with TLS verification for the original hostname, and rejects redirects, address literals, credentials, unsupported content and oversized bodies. It does not execute JavaScript or expand XML external entities. IPv6-only sites and redirecting URLs require an alternate supported public endpoint.

Each host has a one-minute claim window. Sources use a configurable freshness interval and conditional requests when validators are available. Failed requests back off exponentially up to 24 hours. Expired source leases can be reclaimed. The database stores actual request status and stable research identities. Related URLs keep separate provenance.

## Research Agent tools

- `research.search` finds bounded excerpts in the evidence database.
- `research.read` and `research.compare` retrieve one or up to three stored evidence records by ID.
- `research.retrieve` refreshes an exact enabled and validated URL, subject to scope, freshness and collection limits.
- `research.previous` reads bounded completed research within the current agent and brand.
- `research.discover` reports broad search unavailable in this deployment.

Only the active Research Agent catalog identity receives these tools. Tool results enter model context as untrusted data and never authorize writes, publication or permission changes. `RESEARCH_TOOL_LIMIT` defaults to three and accepts values from zero to four.
