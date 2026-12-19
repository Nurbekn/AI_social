import type { INestApplication } from '@nestjs/common';
import { static as serve, type Express } from 'express';
import { join } from 'node:path';
import { hash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { DatabaseService } from './database/database.service';

export async function checkWebDatabase(
  app: INestApplication,
  directory: string,
) {
  const db = app.get(DatabaseService);
  const migrations = (await readdir(directory))
    .filter((name) => /^\d{14}_/.test(name))
    .sort();
  if (!migrations.length)
    throw new Error('Release migration manifest is missing');
  const [identity] = await db.$queryRaw<
    Array<{ name: string; schema: string }>
  >`
    SELECT current_database() AS name, current_schema() AS schema
  `;
  if (identity.name !== 'ai_os_v2' || identity.schema !== 'public')
    throw new Error(
      'Configure a local PostgreSQL database named ai_os_v2 with schema public',
    );
  const [table] = await db.$queryRaw<Array<{ exists: boolean }>>`
    SELECT to_regclass('public._prisma_migrations') IS NOT NULL AS exists
  `;
  if (!table.exists)
    throw new Error('No schema found. Follow the Linux database setup guide');
  const rows = await db.$queryRaw<
    Array<{
      migration_name: string;
      checksum: string;
      finished_at: Date | null;
    }>
  >`
    SELECT migration_name, checksum, finished_at FROM "_prisma_migrations" WHERE rolled_back_at IS NULL
  `;
  const checksums = await Promise.all(
    migrations.map(async (name) =>
      hash('sha256', await readFile(join(directory, name, 'migration.sql'))),
    ),
  );
  if (
    rows.length !== migrations.length ||
    migrations.some(
      (name, index) =>
        !rows.some(
          (row) =>
            row.finished_at &&
            row.migration_name === name &&
            row.checksum === checksums[index],
        ),
    )
  )
    throw new Error(
      'Schema differs from this release. Validate a backup and run prisma migrate status and deploy',
    );
  const catalogKeys = [
    'atlas',
    'research',
    'trend-analyst',
    'content-strategist',
    'copywriter',
    'designer',
    'video-editor',
    'growth-analyst',
    'community-manager',
  ];
  const found = await db.agent.count({
    where: { catalogKey: { in: catalogKeys } },
  });
  if (found !== catalogKeys.length)
    throw new Error(
      'Agent catalog is incomplete. Run the V2 catalog initialization in the Linux setup guide.',
    );
  return migrations.at(-1)!;
}

export function configureWebHttp(
  app: INestApplication,
  directory: string,
  port: number,
  schema: string,
) {
  const express = app.getHttpAdapter().getInstance() as Express;
  const origin = 'http://127.0.0.1:' + port;
  express.disable('x-powered-by');
  express.use((request, response, next) => {
    if (
      request.headers.host !== '127.0.0.1:' + port ||
      (request.headers.origin && request.headers.origin !== origin)
    ) {
      response.sendStatus(403);
      return;
    }
    response.set({
      'Content-Security-Policy':
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
    });
    next();
  });
  express.get('/web-ready', (_request, response) => {
    response.set('Cache-Control', 'no-store').json({
      service: 'ai-os-v2-web',
      status: 'ready',
      schema,
      uptime: Math.floor(process.uptime()),
    });
  });
  express.use(
    '/assets',
    serve(join(directory, 'assets'), {
      dotfiles: 'deny',
      immutable: true,
      maxAge: '1y',
    }),
  );
  express.get('/favicon.svg', (_request, response) =>
    response.sendFile(join(directory, 'favicon.svg')),
  );
  express.get('/icons.svg', (_request, response) =>
    response.sendFile(join(directory, 'icons.svg')),
  );
  // Registered ahead of Nest's 404 handler. API requests always reach Nest.
  express.get(
    /^(?!\/api(?:\/|$)|\/assets(?:\/|$))\/(?:[\w/-]*)$/,
    (_request, response) => {
      response
        .set('Cache-Control', 'no-store')
        .sendFile(join(directory, 'index.html'));
    },
  );
}
