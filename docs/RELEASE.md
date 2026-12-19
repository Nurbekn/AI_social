# AI OS 0.8.3 Linux release readiness

**Release candidate.** The Linux x86-64 Debian artifact is at `release/ai-os-v2_0.8.3_amd64.deb`. The build host uses Ubuntu 26.04. Installer size is 140,139,508 bytes. SHA-256 is `0d1d02d9c7d7f25ebb744fc970f8ef318a6bbd27e6946f9559e656bfcf5cb873`. Required dependencies and setup are in the [Linux desktop guide](features/desktop.md).

## Scope

- Standalone Electron production shell, loopback backend lifecycle, PostgreSQL migration and catalog prechecks, authenticated API, system tray behavior and optional XDG login launch. Desktop renderer sandboxing remains enabled.
- Existing local worker and durable recovery. Settings exposes worker/scheduler state, the automatic-work pause, backups, encrypted export, and file usage.
- Atlas resolves a subsequent image request from an identifiable persisted draft in the same conversation. Evidence, drafts, creative media preparation, publication preflight, Growth Lab, manual community review and approvals stay in the existing application paths.
- The actual V2 database received `20261216190000_autonomous_office` and `20261216200000_growth_community_intelligence`; Prisma reports 26 applied migrations. The pre-migration archive was restored against the matching PostgreSQL image and checked against the original baseline of 12 agents, five archived prompt revisions and 24 migrations. After deployment, a read-only query confirmed all 26 migration checksums, 12 agents and five archived prompt revisions. The actual database has no TechTunez profile. Task 08 adds no schema migration. V1 was untouched.
- The [built-in prompt audit](audit/task-08-agent-prompts.md) covers the nine effective built-ins, role/tool boundaries and proposed changes. The active texts matched the checked-in defaults. No prompt revision was activated.

## Owner rollout

1. Install the package and configure the already migrated V2 PostgreSQL instance and existing storage path. Copy configuration privately and enter the owner token in Settings.
2. Launch from the regular Linux desktop session and verify minimize, tray close/reopen, desktop exit and restart. Confirm normal operator controls before running autonomous work.
3. Create and validate a post-upgrade backup. Restore to an empty, separate database before using it in recovery. Keep file-based media, configuration and the keyring recovery material in separate protected copies.
4. Add TechTunez’s owner-approved Brand DNA and permissions. Review the prompts, editorial workflow and platform preflight. Keep publication and automated replies off unless explicitly authorized. If testing providers, select a verified eligible model and confirm zero-paid usage before running inference.

## Release priorities

| Priority | Outstanding work |
| --- | --- |
| P0 | Verify the installed, sandboxed Electron GUI in the owner’s Linux session. A development launch reported that the Electron sandbox helper lacked root ownership, unprivileged UID mapping is blocked, and installing the package requires interactive sudo. |
| P1 | Verify live eligible GPT and Gemini inference and production Telegram/Instagram permissions and analytics. Provide complete native account/credential editing for Gemini and platforms, authorized comment ingestion and reconciled reply delivery, and complete the real TechTunez rollout. Media-inclusive backup and restore require the offline procedure. |
| P2 | Broader public search, automated Uzbekistan event coverage, richer scheduling, brand asset reuse, optional Whisper verification, and additional analytics. |
| Unsupported | Antigravity execution, GPT Image generation, AI video, financially unverified ElevenLabs/cloud transcription, LinkedIn delivery, and live community replies. |

## Verification

| Check | Result |
| --- | --- |
| Builds and static checks | Frontend and backend builds and both lint checks passed. Desktop scripts passed syntax checks. |
| Regression | 59 unit tests and 28 disposable PostgreSQL integration cases passed with 26 migrations. A targeted rerun verified the expanded TechTunez scenario. |
| TechTunez | Disposable PostgreSQL persisted owner API Brand DNA, scoped research evidence, opportunity, editorial copy, edits, visual brief, local graphic and publication preflight. Mocked Instagram delivery and analytics produced persisted metrics and an approved brand strategy. Inference, external evidence collection and platform transport used fixtures. |
| Media and workflows | The integration suite rendered real local carousels and clips. It covered Content Bank, interruption leases, approval boundaries, Growth Lab, community drafts and uncertainty reconciliation. |
| Packaged backend | Extracted from the 0.8.0 installer and run with Electron’s Node runtime against disposable PostgreSQL. Verified built assets, owner authentication, cross-origin rejection, CSP, paused office controls, duplicate-worker exclusion and shutdown when the parent pipe closed. |
| Backup and restore | The 0.8.0 packaged scripts created and validated a fresh archive, exported it encrypted, rejected a wrong passphrase, and restored into a separate empty database. The recovered database retained 26 migrations and nine catalog agents. The restore paused automation and external delivery in the same transaction and refused the now populated target. |
| Packaged GUI | A launch from the extracted package failed with exit 133 because an unprivileged extraction could not install the root-owned Chromium helper. User namespaces are restricted, and package installation needs interactive sudo. Tray, keyboard navigation and end-to-end Electron interactions remain unverified. |
| Measured performance | The 0.8.0 packaged backend was ready in 824 ms in the disposable check. The production JavaScript bundle is 449.29 kB, or 134.55 kB gzipped. Idle CPU, memory and full window startup were not benchmarked. |

The first Atlas context integration run exposed an unresolved reference after explicit draft inspection. The consolidated rerun passed after the draft reference was checked against the persisted turn. An initial release restore also exposed the dump’s empty search path, so the policy update now uses a schema-qualified relation. The 0.8.0 package passed restoration. Before the actual V2 migration, the first restore attempt from the host client failed with an unsupported column option. Validation repeated successfully using the exact server image and its matched client. The verified pre-upgrade archive is privately stored as `backend/storage/backups/task-08-verified-1797478374621.dump`.

Skipped live checks include provider inference and eligibility confirmation, real publication, community delivery, actual platform analytics, and Whisper. No paid credits were consumed and no production automation was enabled.

### 0.8.1 launcher correction

The owner’s installed 0.8.0 window reported missing production builds. The installer contained both builds, but Electron’s unpacked `resources/app` layout was classified as development mode. The launcher now selects the runtime from the installed layout and uses that same detection for development tools and login launch. The extracted 0.8.1 installer and source layout both passed a path regression check with Electron reporting development mode. An installed GUI rerun remains pending because upgrading the host package requires interactive sudo.

### 0.8.2 Linux display compatibility

The installed launcher prefers X11 when `DISPLAY` is present and supports explicit native Wayland and GPU-disabled startup. The desktop shortcut exposes all three launch actions. The extracted Debian launcher passed nine argument and session checks, its desktop entry passed validation, and package contents confirmed the sandbox helper is root-owned with mode 4755. A live launch from the upgraded installed package remains pending interactive installation.

### 0.8.3 installed startup investigation

The live Debian 0.8.0 process reported `app.isPackaged=false` with executable `/opt/ai-os-v2/electron`, resources at `/opt/ai-os-v2/resources` and app at `/opt/ai-os-v2/resources/app` when launched from `/tmp`. Its installed frontend and backend existed under `resources/runtime`. Its runtime lookup chose the development path. The rebuilt package marks its installed layout explicitly and resolves the bundled runtime relative to its application entry point.

The staged 0.8.3 package opened a sandboxed XWayland window using the host’s installed Chromium helper and the existing V2 configuration. The production frontend loaded, the API returned healthy, and owner authentication was ready in 1,457 ms. This staged run is separate from verification of the installed application-menu entry.

The subsequent installed 0.8.3 launch was also confirmed. Atlas rendered in the desktop window, the local health endpoint returned healthy, and the startup log recorded backend readiness and owner token verification in 1,384 ms. The renderer’s owner session is unlocked separately in Settings.
