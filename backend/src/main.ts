import { Client } from 'pg';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { configureApplication } from './bootstrap';
import { checkWebDatabase, configureWebHttp } from './web-http';

async function bootstrap() {
  const frontend =
    process.env.AIOS_WEB_FRONTEND ??
    process.env.AIOS_DESKTOP_FRONTEND;
  try {
    const app = await NestFactory.create(AppModule, {
      abortOnError: false,
    });
    app.enableShutdownHooks();
    if (process.env.AIOS_DESKTOP_INSTANCE) {
      process.stdin.once('end', () => process.kill(process.pid, 'SIGTERM'));
      process.stdin.resume();
    }
    configureApplication(app);
    const port = Number(process.env.PORT ?? 3000);
    if (frontend) {
      const schema = await checkWebDatabase(
        app,
        (process.env.AIOS_WEB_MIGRATIONS ??
          process.env.AIOS_DESKTOP_MIGRATIONS)!,
      );
      configureWebHttp(app, frontend, port, schema);
    }
    await ownBackend();
    await app.listen(port, '127.0.0.1');
  } catch (error) {
    if (!frontend) throw error;
    const message =
      error instanceof Error &&
      /^(Configure a local|No schema found|Schema differs|Release migration|Agent catalog|Another AI OS)/.test(
        error.message,
      )
        ? error.message
        : 'Backend could not initialize. Check PostgreSQL availability, credentials, configuration and the desktop port.';
    console.error(message);
    process.exit(1);
  }
}

async function ownBackend() {
  const client = new Client({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 6000,
    keepAlive: true,
    keepAliveInitialDelayMillis: 10000,
  });
  // A dedicated connection holds the session lock for the backend process.
  client.on('error', () => process.kill(process.pid, 'SIGTERM'));
  await client.connect();
  const {
    rows: [lock],
  } = await client.query<{ acquired: boolean }>(
    'SELECT pg_try_advisory_lock(182738619, 2) AS acquired',
  );
  if (!lock.acquired) {
    await client.end();
    throw new Error(
      'Another AI OS V2 backend is already using this database. Stop it before starting this installation.',
    );
  }
}

void bootstrap();
