# AI OS V2 contributor instructions

## Token-Saving Rule
- Always start with only `docs/MAP.md` and the single relevant spec (`docs/REELS_SPEC.md` or `docs/TELEGRAM_SPEC.md`).
- Update the matching spec concisely after changes and keep its paths, key functions, and endpoints exact.

Then read `docs/PROGRESS.md` and the code relevant to the current task. Keep V1 untouched.

## Verification rules (mandatory)

- After every meaningful code change, run `npm run build:all`, `npm --prefix backend test -- --runInBand`, and `npm run lint` (`eslint .` must pass with 0 errors).
- Run `npm --prefix backend run test:postgres` when database, security, permissions, scheduling, or publishing code changes.
- Take and verify a `pg_dump` backup before applying any Prisma migration.
- Never claim a live integration (Telegram, Instagram/Zernio, AI generation, publishing) works without real execution evidence.
- Preserve security, data integrity, publication safeguards, and provider spending restrictions (no Astra, no automatic paid fallback).
- Update `docs/PROGRESS.md` with exact test counts and skipped checks after each task.
