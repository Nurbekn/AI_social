# AI OS V2 configuration audit

This inventory distinguishes implemented settings, workstation readiness, and capabilities that have no live application path. The example is [backend/.env.example](../backend/.env.example). Keep the real `backend/.env` private. The audit did not change V1 or V2 credentials, database settings or feature flags.

## Configuration sources and validation

- Standalone NestJS normally loads `.env` from its working directory through Nest ConfigModule. Start from `backend/` or supply the environment explicitly. Nest listens on loopback. The standalone default port is 3000.
- The installed Electron launcher reads `${XDG_CONFIG_HOME:-$HOME/.config}/AI OS/.env` or the file named by the launcher environment `AIOS_DESKTOP_ENV`. It enforces private file permissions, expects loopback PostgreSQL at `127.0.0.1` with database `ai_os_v2`, checks `public` schema and the migration ledger, and requires a 64-character lowercase hexadecimal owner token. Existing workstation defaults link to the checkout’s config and storage. Nest uses the environment passed by Electron and skips loading a second dotenv file. Relaunch the desktop completely after a config change.
- PostgreSQL and the bearer guard require `DATABASE_URL` and `OWNER_API_TOKEN`. The renderer stores the unlocked bearer in memory. Unlock in **Settings → Local authentication** each session. Desktop launch validation and renderer unlock are separate.
- Validation is distributed across startup and individual adapters. Most opt-ins require the literal string `true`. Settings and the platform pages show a subset of readiness. A present key, a verified connection, permission to publish, and permission to incur provider charges are distinct.
- Runtime data directories are relative to the backend process working directory. Desktop uses its profile or `AIOS_DESKTOP_STORAGE` as that directory. The frontend uses same-origin `/api`. Development Vite proxies to 127.0.0.1:3000.

## Backend environment inventory

| Variable | Classification and effect |
| --- | --- |
| `DATABASE_URL` | Required PostgreSQL connection string. Keep the configured V2 target and any password private. Also used by Prisma, catalog seeding and maintenance. |
| `OWNER_API_TOKEN` | Required local bearer secret. Must be 64 lowercase hexadecimal characters. Enter it in Settings to unlock. No on-screen token creation or rotation. |
| `POSTGRES_PASSWORD` | Required for the bundled Docker Compose PostgreSQL service. Nest uses the connection URL. Keep both settings consistent with the actual database role. |
| `PORT` | Optional standalone API port, default 3000. Electron overrides it. Vite’s development proxy points to 3000. |
| `ENABLE_LOCAL_SCHEDULER` | Optional, default off. Allows due automatic local work. The database pause and emergency stop still apply. |
| `ENABLE_AUTONOMOUS_PUBLISHING` | Optional, default off. Additional gate for automatic publication. Platform flags, target confirmation and PostgreSQL policy still govern execution. |
| `OWNER_TIMEZONE` | Optional IANA timezone for Atlas and Office scheduling. Defaults or falls back to `Asia/Tashkent`. |
| `OFFICE_WORKFLOW_CONCURRENCY` | Optional integer 1–2, default 2. Does not lift provider or worker capacity checks. |
| `AGENT_RETRIEVAL_TOKEN_BUDGET` | Optional integer 0–16384, default 4096. Code uses UTF-8 bytes as its approximate retrieval budget. |
| `RESEARCH_TOOL_LIMIT` | Optional integer 0–4, default 3, for scoped Research Agent calls. |
| `GPT_PLAN_USAGE_CONFIRMED`, `GPT_MODEL`, `GPT_ALLOWED_MODELS`, `GPT_ROUTE_*` | Optional env opt-in defaults off. GPT inference, discovery and model assignment are restricted to exact IDs listed in `GPT_ALLOWED_MODELS`; per-task route IDs must also be in that allowlist. Astra is blocked. Sign-in, sharing and separate confirmation of the active account in Settings remain required. Confirmation of the selected account is held in backend memory. |
| `GEMINI_API_KEY`, `GEMINI_MODEL`, `GEMINI_FREE_MODELS`, `GEMINI_ROUTE_*`, `GEMINI_FREE_KEY_SHA256`, `GEMINI_FREE_TIER_CONFIRMED`, `ENABLE_GEMINI_INFERENCE` | Optional integration. Key enables read-only listing. Inference requires both boolean flags, an exact eligible model ID from discovery and the configured key’s SHA-256 fingerprint. Only models in `GEMINI_MODEL` or `GEMINI_FREE_MODELS` can be used. V2 relies on owner verification of the billing-disabled project/model. A fingerprint alone cannot prove billing eligibility. Per-model RPM/TPM/RPD limits are reserved in PostgreSQL under a 50% local budget. |
| `ENABLE_GOOGLE_DECISIONS`, `GEMINI_FREE_DECISION_MODELS` | Optional public-article Decision API. Disabled with `false` and an empty model list by default. Do not enable until the project's model access, free quota and API contract are verified. |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHANNEL_ID`, `ENABLE_TELEGRAM_PUBLISHING` | Optional integration. Token format is checked; channel must be the numeric `-100…` ID. Boolean delivery gate defaults off. Status checks bot membership and administrator posting permission. |
| `ENABLE_TELEGRAM_AUDIENCE_METRICS`, `TELEGRAM_ANALYTICS_BRAND_ID` | Optional separate opt-in for Telegram member-count snapshots scoped to an exact Brand DNA UUID. Uses the same bot and channel. |
| `ZERNIO_API_KEY`, `ZERNIO_INSTAGRAM_ACCOUNT_ID`, `ENABLE_ZERNIO_PUBLISHING` | Optional integration. Require API key and exact connected Instagram account ID from V2’s account list. Publishing defaults off. |
| `ENABLE_ZERNIO_POST_ANALYTICS`, `ZERNIO_ANALYTICS_BRAND_ID` | Optional separate opt-in for post analytics for an exact Brand DNA UUID. Requires a V2 publication with a verified Zernio receipt and the matching configured account. |
| `STUDIO_WHISPER_MODEL` | Optional absolute path to a regular local whisper.cpp model file, at most 4 GiB. Requires FFmpeg and either a `whisper-cli` executable on `PATH` or the explicit CLI path. |
| `STUDIO_WHISPER_CLI` | Optional absolute path to a trusted local whisper.cpp executable. |
| `ENABLE_ELEVENLABS`, `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID` | Optional Reels narration and music. Both require the explicit enable flag and key. Narration uses Eleven v3 and a 600-character limit. Instrumental music uses `music_v2_5` and requires a paid Music API subscription. Before generating, the backend verifies available credits and blocked overage, reserves half of the owner's capped 10,000-credit budget, and checks room for twice the displayed music estimate. |

### Desktop, tooling and legacy settings

| Scope | Keys and behavior |
| --- | --- |
| Desktop launch environment | `AIOS_DESKTOP_DATA` chooses the private profile, `AIOS_DESKTOP_ENV` selects the config file, `AIOS_DESKTOP_STORAGE` sets the backend working directory, and `AIOS_DESKTOP_PORT` selects the loopback port (32108 by default, valid range 1024–65535). Set these before launching Electron. |
| Linux launcher | `AIOS_DISPLAY_MODE=auto\|x11\|wayland` and `AIOS_DISABLE_GPU=0\|1`. The launcher prefers X11 when `DISPLAY` exists and no override is given. Menu actions expose the display choices. |
| Desktop-generated child settings | `AIOS_BACKEND_ROOT`, `AIOS_DESKTOP_FRONTEND`, `AIOS_DESKTOP_MIGRATIONS`, `AIOS_DESKTOP_INSTANCE`, `PORT`, `ELECTRON_RUN_AS_NODE` and `NODE_OPTIONS` are assigned by the launcher. Keep these out of the private example. |
| Host environment | `PATH` resolves PostgreSQL clients, FFmpeg, FFprobe, Whisper, Codex, Antigravity and Secret Service helpers. Electron forwards relevant session variables including `HOME`, `LANG`, `DISPLAY`, `WAYLAND_DISPLAY`, `XDG_RUNTIME_DIR` and `DBUS_SESSION_BUS_ADDRESS`. `XDG_CONFIG_HOME` influences the login entry and default configuration location. |
| Development and maintenance | `AI_OS_OFFLINE_TEST` and `PG_BIN` are test-only. `DOTENV_CONFIG_PATH` is a dotenv tooling override, and the maintenance scripts derive `PGHOST`, `PGPORT`, `PGDATABASE`, `PGUSER`, `PGPASSWORD` and `PGCONNECT_TIMEOUT` from the selected connection. `VITE_ATLAS_API_URL` appears in legacy frontend service modules with no current imports. It is unnecessary in desktop or the current development frontend. |
| Unused V2 keys present locally | `ENABLE_ANTIGRAVITY_EXECUTION`, `TELEGRAM_DISCUSSION_CHAT_ID`, `ENABLE_TELEGRAM_COMMENT_SYNC`, `ENABLE_TELEGRAM_AUTO_REPLY`, `ENABLE_WEB_SEARCH`, `WEB_SEARCH_PROVIDER`, `WEB_SEARCH_API_KEY`, `FFMPEG_PATH`, `FFPROBE_PATH`, `ELEVENLABS_MONTHLY_CHARACTER_BUDGET`. None controls a V2 runtime capability. |
| Obsolete template keys | `INSTAGRAM_ACCESS_TOKEN` and `INSTAGRAM_API_VERSION` belonged to a direct Meta configuration path. Current V2 uses Zernio. Removed these and the unused Antigravity execution flag from the example. |

## Integration readiness

| Integration | Implemented and configurable | Workstation finding or missing capability |
| --- | --- | --- |
| Telegram publishing | Text, photo, album and video preparation and gated delivery. UI inspects status and policy and supports publication preparation. Bot token, numeric channel and env flags require private config and restart. | The V2 token passed read-only bot verification. Its configured target is a public handle, which Telegram resolved with administrator posting rights for the current V2 bot. V2 requires the corresponding numeric channel ID. Publication is off. No post was sent. |
| Telegram discussion groups and community | Telegram status reads the linked discussion ID from channel metadata. Community Manager supports redacted manual imports and local reply drafts and approvals. | Telegram reported an associated discussion group. V2 has no polling/webhook ingestion or external reply delivery. Discussion and auto-reply env keys cannot activate these features. |
| Telegram and Instagram analytics | Growth Lab can trigger collection and import verified metrics manually. | Both live collection gates and both brand bindings are absent. Telegram needs the numeric channel. Instagram needs the verified account and publication receipt. |
| Zernio Instagram | Status/account discovery, image/carousel/video delivery and scoped post analytics through V2’s `zernio.com/api/v1` adapter. API key and connected-account selection require private env config. | The configured key was accepted by V2’s read-only account-list endpoint and returned one active Instagram account. The target account ID is absent and publication is off. No live delivery attempted. |
| GPT text | Settings supports ChatGPT account connection, selection, disconnection, model discovery and a session confirmation. Model pinning and router funding opt-in are env settings. | Router opt-in present and enabled. The local SIWC SDK and Secret Service helper exist. Active account, sharing and current profile confirmation still require verification. No API key or automatic paid fallback is used, and the 50% reserve is a local target when the provider does not expose remaining quota. |
| Gemini text | Key/model discovery and readiness are implemented. Settings inspects the status; key, model, fingerprint and free-tier opt-ins are env-only. | The configured key returned text-capable models from Google’s read-only list endpoint. Model empty; key fingerprint absent and funding/inference switches off. No inference or charge attempted. |
| Antigravity and Codex | Existing local CLIs supply connection/model/quota diagnostics. Settings exposes Antigravity status and quota. | Both executables are on the audit shell’s PATH. Antigravity inference stays disabled in code. Credential presence or an env switch cannot add execution. Codex diagnostics do not provide a fallback for the text router. |
| Image and video generation | Local graphics, authorized source media, uploads, and local video editing/export are implemented. | Production image provider registry is empty. GPT Image, AI video and paid fallback have no eligible implementation. |
| ElevenLabs | Internal quota-checked adapter only. | Key and voice are empty and opt-in off. Even populated settings would need an explicitly wired, approved application path. |
| Whisper and FFmpeg | Studio can render locally and transcribe using an installed Whisper model. | FFmpeg and FFprobe are present on PATH. Whisper CLI was not found on the audit shell PATH and no model is configured. There is no cloud transcription integration. |
| Research and web search | Public RSS/Atom, GitHub releases and configured public pages feed persisted research. Source management is available through the application. | No broad web-search adapter or automated dedicated Uzbekistan event feed. A web-search key or flag cannot add either capability. |

### Verification boundary

The live loopback health endpoint returned HTTP 200. The current private file’s bearer received HTTP 401 from the running owner API, so authenticated GPT and Antigravity status could not be established through that process. This audit did not restart it or change the token. Telegram bot/channel permissions, Zernio account discovery, and Gemini model discovery were verified separately using read-only calls. No inference, publishing, credential writes, or full regression tests were performed.

Optional tuning keys absent from the local file include `OFFICE_WORKFLOW_CONCURRENCY`, `RESEARCH_TOOL_LIMIT` and `GPT_MODEL`; all have default behavior. Local scheduler, automatic publication, platform publishing and Gemini inference remain disabled in the file. Both required bootstrap keys are present with valid syntax.

## Reusing V1 credentials

The comparison was read-only. Neither file was copied, and no secret, channel identifier or account identifier was printed.

- **Telegram:** V1 and V2 have different bot tokens. The V1 token has a compatible format, but its current rights were not probed. Both config files use the same handle where V2 needs a numeric channel ID. Reuse the current V2 bot where possible because the read-only check confirmed its rights. If the owner chooses the V1 bot, verify it separately and retain a single owner for update delivery. Never move the V1 discussion ID or V1 enable flags into V2 expecting ingestion, replies or posting to activate. [Telegram Bot API](https://core.telegram.org/bots/api).
- **Zernio:** The same API key is already present in both files. The V1 env has no account ID override; its adapter falls back to a code default and uses `api.zernio.com/v2`. Discover the corresponding active professional account through V2’s adapter and verify the expected account, permissions, billing and analytics. Do not copy the hard-coded ID as a trusted default or enable delivery while auditing. A separately scoped key is preferable if both applications remain active. [Zernio Instagram](https://docs.zernio.com/platforms/instagram) and [key scoping](https://docs.zernio.com/security).

## Recommended ownership of settings

- **Environment or launcher profile:** Database location, local bind/ports, desktop paths, tool paths through `PATH`, local Whisper model, and fail-closed deployment opt-ins. Keep bootstrap choices stable between restarts.
- **Secure credential storage:** Provider keys, bot tokens, owner bearer, and database passwords. V2 currently reads most from a mode-600 file. GPT sessions already use encrypted local storage and a Linux keyring lookup. An eventual keyring migration should preserve existing credentials and support rotation, with safe fallback for headless deployments.
- **PostgreSQL:** Non-secret operational preferences and audit history. Keep existing owner/brand publication and community policy, scope, schedules, quotas, and records there. Account targets, analytics brand bindings, verified provider/model preferences and source configuration fit typed database settings with explicit owner authorization. Store credential references rather than plaintext tokens there.


### Model selection and webhook

- Agent-specific models are checked against the connected provider. Gemini models beyond `GEMINI_MODEL` require explicit `GEMINI_FREE_MODELS` entries after confirming free access for the project. Quota state is project/model scoped and persists across restarts.
- `ZERNIO_WEBHOOK_SECRET` enables the signed webhook receiver on loopback port 3001. Instagram webhook delivery still requires an explicitly configured public HTTPS tunnel; no public endpoint is configured here.
