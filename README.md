# AI OS V2

AI OS is a local AI workspace for research, editorial production, creative media, scheduling and growth analysis. Atlas is the primary interface. The React UI and NestJS API share one loopback origin, with PostgreSQL storing operational data.

## Local website

With the V2 PostgreSQL service running and the existing private `backend/.env` in place, exit AI OS Desktop completely if it is running. Only one backend can use the V2 database at a time.

```sh
npm run start:web
```

Open [http://127.0.0.1:3000](http://127.0.0.1:3000) with the default configuration. In **Settings → Local authentication**, enter the existing `OWNER_API_TOKEN` from the private file, then return to Atlas. The browser keeps the token in memory for the current page, so a full reload requires unlocking again.

If the production builds are missing or stale, install the project dependencies and run `npm run build` and `npm --prefix backend run build` before starting. Stop the web server with Ctrl+C. The listener is local to this computer.

## Linux desktop release candidate

See the [Linux desktop guide](docs/features/desktop.md) for dependencies, first launch, existing V2 upgrades, backups and recovery. See [release readiness](docs/RELEASE.md) for the installer path, verification results, and open issues.

```sh
npm ci
npm --prefix backend ci
npm run package:linux
```

The Linux x86-64 build produces `release/ai-os-v2_0.8.3_amd64.deb`. It includes Electron, the compiled frontend and the backend runtime. PostgreSQL remains a separately configured local service.

## Development

Use Node.js 22 or newer and follow [backend setup](backend/README.md). In separate terminals, run `npm --prefix backend run start:dev` and `npm run dev`. The Vite proxy forwards authenticated API requests to the local backend. The owner token is entered in Settings.

## Documentation

- [Architecture](docs/ARCHITECTURE.md)
- [Roadmap](docs/ROADMAP.md)
- [Progress](docs/PROGRESS.md)
- [Provider management](docs/features/provider-management.md)
- [Platform management](docs/features/platform-management.md)
- [Built-in prompt audit](docs/audit/task-08-agent-prompts.md)
