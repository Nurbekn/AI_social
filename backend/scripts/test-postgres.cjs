const { spawn, spawnSync } = require('node:child_process');
const {
  closeSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} = require('node:fs');
const { randomUUID } = require('node:crypto');
const { devNull, tmpdir } = require('node:os');
const { join, resolve } = require('node:path');
const assert = require('node:assert/strict');
const { setTimeout: delay } = require('node:timers/promises');

const singleUser = process.argv.includes('--single-user');
const testFilter = process.argv.find((arg) =>
  arg.startsWith('--test-name-pattern='),
);
const pgBin = process.env.PG_BIN ?? '/usr/lib/postgresql/16/bin';
const workspace = mkdtempSync(join(tmpdir(), 'aios-phase-pg-'));
const data = join(workspace, 'data');
const database = 'aios_phase_test';
const port = '55483';
const user = 'aios_fixture';
const marker = randomUUID();
const env = {
  PATH: process.env.PATH,
  LANG: 'C.UTF-8',
  AI_OS_OFFLINE_TEST: '1',
  DOTENV_CONFIG_PATH: devNull,
  AI_OS_PHASE_TEST_MARKER: marker,
};

function run(command, args, { input, env: childEnv = env, stdio } = {}) {
  const iteration = randomUUID();
  const stdinPath = join(workspace, `${iteration}.in`);
  const outputPath = join(workspace, `${iteration}.out`);
  writeFileSync(stdinPath, input ?? '');
  const stdin = openSync(stdinPath, 'r');
  const output = openSync(outputPath, 'w');
  try {
    const result = spawnSync(command, args, {
      env: childEnv,
      stdio: stdio ?? [stdin, output, output],
    });
    if (result.error) throw result.error;
    const transcript = readFileSync(outputPath, 'utf8');
    if (result.status !== 0)
      throw new Error(`${command} exited with ${result.status}\n${transcript}`);
    return transcript;
  } finally {
    closeSync(stdin);
    closeSync(output);
  }
}

function pg(name, args, options) {
  return run(join(pgBin, name), args, options);
}

function statement(sql, db = database) {
  const output = pg('postgres', ['--single', '-j', '-D', data, db], {
    input: `${sql}\n\n`,
  });
  if (/\b(?:ERROR|FATAL|PANIC):/.test(output)) throw new Error(output);
  return output;
}

function verifySql() {
  statement(`CREATE DATABASE "${database}";`, 'postgres');
  const root = resolve('prisma/migrations');
  const migrations = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();
  for (const migration of migrations) {
    if (migration.endsWith('_publication_safety')) {
      statement(`
        INSERT INTO "Publication" (id, "draftId", "draftRevision", platform, "targetId", status)
        VALUES ('legacy-sent', 'draft-one', 1, 'telegram', 'fixture', 'PUBLISHED'),
               ('legacy-inflight', 'draft-two', 1, 'telegram', 'fixture', 'PUBLISHING'),
               ('legacy-uncertain', 'draft-three', 1, 'instagram', 'fixture', 'UNKNOWN');
      `);
    }
    statement(readFileSync(join(root, migration, 'migration.sql'), 'utf8'));
    console.log(`Applied ${migration}`);
  }
  const output = statement(`
    SELECT
      (SELECT count(*) FROM "Publication") AS preserved_publications,
      (SELECT count(*) FROM "Publication" WHERE status = 'UNCERTAIN') AS uncertain_publications,
      (SELECT count(*) FROM "Publication" WHERE status = 'PUBLISHED') AS published_publications,
      (SELECT count(*) FROM "PublicationAttempt" WHERE "reservedAt" IS NOT NULL AND NOT retryable) AS historical_attempts,
      (SELECT column_default FROM information_schema.columns
        WHERE table_name = 'PublicationAttempt' AND column_name = 'status') AS attempt_default;
  `);
  assert.match(output, /preserved_publications = "3"/);
  assert.match(output, /uncertain_publications = "2"/);
  assert.match(output, /published_publications = "1"/);
  assert.match(output, /historical_attempts = "3"/);
  assert.match(output, /attempt_default = "'PENDING'::"PublicationStatus""/);
  console.log(
    `${migrations.length} SQL migrations passed on isolated PostgreSQL. Historical publications and attempt defaults verified.`,
  );
}

async function verifyWithServer() {
  writeFileSync(join(workspace, 'fixture-marker'), marker, { mode: 0o600 });

  // The test client uses the cluster directory as its private Unix socket path.
  const log = join(workspace, 'postgres.log');
  const output = openSync(log, 'w');
  const server = spawn(
    join(pgBin, 'postgres'),
    [
      '-D',
      data,
      '-h',
      '',
      '-k',
      workspace,
      '-p',
      port,
      '-c',
      'unix_socket_permissions=0700',
    ],
    { env, stdio: ['ignore', output, output] },
  );
  closeSync(output);
  const exit = new Promise((done) => {
    server.once('close', done);
    server.once('error', done);
  });
  try {
    for (let i = 0; i < 50; i++) {
      if (server.exitCode !== null || server.signalCode !== null)
        throw new Error(readFileSync(log, 'utf8'));
      const result = spawnSync(
        join(pgBin, 'pg_isready'),
        ['-h', workspace, '-p', port, '-U', user],
        { env, stdio: 'ignore' },
      );
      if (result.status === 0) break;
      if (i === 49)
        throw new Error(
          `Temporary PostgreSQL server did not become ready\n${readFileSync(log, 'utf8')}`,
        );
      await delay(100);
    }
    pg('createdb', ['-h', workspace, '-p', port, '-U', user, database]);
    const url = `postgresql://${user}@localhost:${port}/${database}?host=${encodeURIComponent(workspace)}`;
    const testEnv = {
      ...env,
      DATABASE_URL: url,
      AI_OS_PHASE_TEST_DATABASE: url,
    };
    run(
      process.execPath,
      ['node_modules/prisma/build/index.js', 'migrate', 'deploy'],
      { env: testEnv, stdio: 'inherit' },
    );
    run(
      process.execPath,
      ['node_modules/prisma/build/index.js', 'migrate', 'status'],
      { env: testEnv, stdio: 'inherit' },
    );
    run(
      process.execPath,
      [...(testFilter ? ['--test', testFilter] : []), 'test/app.e2e.cjs'],
      {
        env: testEnv,
        stdio: 'inherit',
      },
    );
  } finally {
    if (server.exitCode === null && server.signalCode === null && server.pid)
      server.kill('SIGTERM');
    await exit;
  }
}

async function main() {
  try {
    pg('initdb', [
      '-D',
      data,
      '--auth=trust',
      '--encoding=UTF8',
      '--no-locale',
      '-U',
      user,
    ]);
    if (singleUser) verifySql();
    else await verifyWithServer();
  } finally {
    rmSync(workspace, { recursive: true, force: true });
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
