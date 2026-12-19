# Database Foundation

## Stack
- PostgreSQL 16
- Prisma ORM 7
- NestJS DatabaseModule

## Initial models
- Agent
- Conversation
- Message

## Decisions
- Separate V2 database from V1.
- Local PostgreSQL through Docker.
- Persistent Docker volume.
- Version-controlled migrations.
- Credentials stored outside Git.
- Generate Prisma Client locally.

## Pending
- Authentication and ownership.
- Agent prompt versioning.
- Brand and workspace isolation.
- Task and automation models.
- Local frontend data migration.
- Audit logs and memory.

## Verification
Local tests pending.
