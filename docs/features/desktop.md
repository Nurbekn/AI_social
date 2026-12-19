# Linux desktop

AI OS 0.8.3 targets Linux x86-64 on distributions that support the pinned Electron release and the packaged native media dependencies. The December 2026 build was produced on Ubuntu 26.04. The system installation owns the Chromium sandbox helper. Use the sandboxed deployment on the target distribution.

## Install or upgrade

Build from this V2 checkout with Node.js 22+, npm, and `dpkg-deb`.

```sh
npm ci
npm --prefix backend ci
npm run package:linux
sudo dpkg -i ./release/ai-os-v2_0.8.3_amd64.deb
```

A production install uses `/opt/ai-os-v2` and the AI OS launcher. Install a local PostgreSQL server or use the existing V2 Docker PostgreSQL service. Use PostgreSQL client tools compatible with the source and recovery database. FFmpeg, FFprobe and DejaVu Sans enable the local media paths. Whisper requires a separately installed `whisper-cli` and a local model. The optional ChatGPT connection also needs its approved local SDK and a working Secret Service keyring.

On upgrade, exit the desktop and any separate V2 backend first. Copy the private data and verify the backup on a disposable database. Run the migration status and deployment commands below before launching the new binary. `sudo apt remove ai-os-v2` removes the package. User data and PostgreSQL are independent of package removal. Turn off **Launch AI OS at login** before uninstalling if it was enabled.

## Display compatibility

The installed **AI OS** shortcut uses X11 when `DISPLAY` is available. In a Wayland session this uses XWayland. On a Wayland-only session the launcher lets Electron select the display backend. The application menu offers **Start with X11 / XWayland**, **Start with native Wayland**, and **Start with GPU acceleration disabled** as shortcut actions. Quit AI OS completely before switching modes, since a second launch focuses the existing window.

For terminal launches, set `AIOS_DISPLAY_MODE=x11`, `wayland`, or `auto`. Explicit `auto` lets Electron choose its native backend. The existing `--ozone-platform=…` argument takes precedence. Set `AIOS_DISABLE_GPU=1` to disable GPU acceleration with any display mode.

```sh
AIOS_DISPLAY_MODE=x11 ai-os-v2
AIOS_DISPLAY_MODE=wayland ai-os-v2
AIOS_DISPLAY_MODE=x11 AIOS_DISABLE_GPU=1 ai-os-v2
```

Keep any existing `AIOS_DESKTOP_ENV` and `AIOS_DESKTOP_STORAGE` settings on terminal launches. Menu actions and launch-at-login use the same launcher with the session environment and default application profile. The display modes retain Chromium sandboxing. [Electron display backend selection](https://www.electronjs.org/blog/electron-38-0).

## Database and first launch

Use a loopback PostgreSQL database named `ai_os_v2` with the `public` schema. On a fresh installation, use a dedicated non-superuser database owner. One local setup option is the existing PostgreSQL 16 Compose service. Create or verify the V2 service with the commands in the [backend setup](../../backend/README.md). Confirm the actual Compose project, mapped port and database name when adopting an existing database. V1 has separate configuration and storage.

For a fresh database, run from the matching V2 source checkout after configuring `backend/.env`. Generate an owner token with `openssl rand -hex 32` and put the result in the private file. Keep scheduler, provider inference and publication opt-ins off during setup.

```sh
cd backend
chmod 600 .env
npx prisma migrate status
npx prisma migrate deploy
npm run build
node dist/src/agents/seed-catalog.js
```

On an empty database, migration status may report pending migrations. Run deployment only after identifying the target. Catalog initialization inserts missing entries and preserves existing prompt revisions. Use the latest release checkout, since older clients may lack required migrations. Deployment needs source and Prisma CLI development tooling. The installed launcher checks the schema and catalog on each startup.

For a fresh install, keep the runtime configuration at `${XDG_CONFIG_HOME:-$HOME/.config}/AI OS/.env`, mode 600. Media lives beneath the profile's `storage/`. Backups, preferences and the latest redacted startup log live beside it. The launcher consumes the configured database and owner token. Open Settings and enter the owner token to authenticate the renderer API session.

To reuse this checkout’s V2 configuration and existing disk-based media explicitly:

```sh
AIOS_DESKTOP_ENV="$PWD/backend/.env" AIOS_DESKTOP_STORAGE="$PWD/backend" ai-os-v2
```

To use the application menu with an existing checkout-based installation, link the default profile’s `.env` and `storage` to the existing private backend configuration and storage. Create the links only when those destination paths are absent. The launcher follows the config file’s existing permissions. The menu entry uses the default profile independently of the working directory.

```sh
aios_profile="${XDG_CONFIG_HOME:-$HOME/.config}/AI OS"
mkdir -p -m 700 "$aios_profile"
ln -sT "$PWD/backend/.env" "$aios_profile/.env"
ln -sT "$PWD/backend/storage" "$aios_profile/storage"
```

In source development, run both builds and substitute `npm run desktop` for `ai-os-v2`. A source launch requires a working Electron sandbox on the host. Set `AIOS_DESKTOP_DATA` to select another private profile or `AIOS_DESKTOP_PORT` to select a different loopback port from the default 32108. This does not relocate the PostgreSQL database. Existing development backends must be stopped before the desktop worker starts.

## Background work

Minimize to leave the local worker running. In **Settings → Desktop**, enable the tray preference to hide the window on close where the desktop environment exposes a tray. The tray and Settings both provide complete exit. The standard installed launcher also offers an opt-in XDG login entry. It runs with the default profile when the owner logs in.

`ENABLE_LOCAL_SCHEDULER=true` explicitly allows the worker to claim due work. **Automation** can pause or resume future automatic claims. Atlas accepts “pause automatic work”, “resume automatic work”, “barcha avtomatik ishlarni vaqtincha to‘xtat” and “avtomatik ishlarni tikla”. Publication remains independently gated. Work already in flight may finish. The backend recovers eligible work using durable leases after restart and sends uncertain external attempts to reconciliation. A powered-off or suspended laptop cannot run jobs. Network-dependent work may fail or defer and stays visible in Atlas and Inbox.

The desktop checks the local configuration, catalog, database identity and migration checksums before launch. Settings shows dependency availability, actual measured file sizes for the local storage and backup trees, available space, and worker and scheduler state. Disk scans are manual and bounded. Studio keeps its reference-aware deletion controls. Media and logs are outside database backup retention.

## Back up and recover

Use **Settings → Local backups** to create and validate a PostgreSQL archive, review local history, schedule automatic backups and set how many automatic backups to keep. Retention runs only after a new automatic backup validates and preserves manual backups. The desktop must be running for automatic creation. Export uses a passphrase and a native save dialog. Store the passphrase independently. Export is encrypted and the local backup directory and files are owner-private by default. Treat dumps as sensitive, including text the owner may have pasted into the workspace.

A database backup includes database-resident image bytes, media metadata, drafts, conversations, policies and history. For a consistent copy that includes file-based media, exit the desktop and other writers, create and validate a database dump, and copy the private `storage/` tree during the same offline window. Keep local credential configuration and any OS-keyring recovery material separately. The database exports exclude the private environment file, OS keyring, and ChatGPT SDK session storage.

Restore into a **fresh, separate, empty** offline V2 database owned by a non-superuser. Use archives you created or have verified with the owner. PostgreSQL dumps contain executable SQL during restore. Use the installed `restore-local.cjs` with Node.js 22+ or the source equivalent. For an encrypted archive, pass the password on standard input using a shell with input echo disabled.

```sh
read -rsp 'Backup passphrase: ' aios_restore_passphrase
printf '%s\n' "$aios_restore_passphrase" | node \
  /opt/ai-os-v2/resources/runtime/backend/scripts/restore-local.cjs \
  /path/to/private-target.env /path/to/backup.aios --confirm-empty-offline-v2
unset aios_restore_passphrase
```

For a trusted local `.dump`, run the same command without the pipe. The restore runs the imported SQL and the paused automation and publication policy in one transaction. Keep the restored service offline while you restore file-based media to the corresponding data directory and confirm migration status and data counts. Point the desktop at the recovered database only after validation. External delivery remains subject to an explicit owner release of the publication stop and to normal per-platform policy gates.

If migration fails, keep the original database and backup intact. Run `prisma migrate status` and inspect the failed migration entry. Verify the backup on a matching server version before retrying. Use `prisma migrate resolve` only after reconciling the actual schema state with that migration. Never reset a data-bearing installation.

## Desktop security

The production frontend and API share a loopback origin with Host and Origin validation and a restrictive Content Security Policy. Electron uses a sandboxed renderer with context isolation, disabled Node integration, denied permissions and blocked external navigation/new windows. The preload exposes only specific desktop operations. Owner-authorized backup IPC verifies the configured bearer token in the main process. The PostgreSQL advisory lock excludes concurrent current-version V2 backends on the same database. The child also exits if its Electron parent closes the dedicated stdin pipe. See the [Electron security checklist](https://github.com/electron/electron/blob/main/docs/tutorial/security.md).

### Consistent offline media copy

With AI OS fully exited and any other V2 writer stopped, use a fresh private destination. Match the client tools to the running V2 server and substitute the verified role and port. Keep the database archive and media tarball as a pair.

```sh
umask 077
mkdir /path/to/new-private-snapshot
pg_dump -h 127.0.0.1 -p V2_PORT -U V2_ROLE --format=custom \
  --no-owner --no-privileges -f /path/to/new-private-snapshot/database.dump ai_os_v2
pg_restore --file=/dev/null /path/to/new-private-snapshot/database.dump
tar -C /path/to/ai-os-profile -cf /path/to/new-private-snapshot/media.tar storage
tar -tf /path/to/new-private-snapshot/media.tar
```

Copy only owner-controlled, regular media files and directories to the fresh target. Inspect archive entries and keep the unpacked storage private. Keep private credentials and older backup files out of media exports. Restore from these files only while the application is stopped.

[Configuration inventory and validation](../CONFIGURATION.md#configuration-sources-and-validation) records the supported environment variables and remaining configuration gaps.
