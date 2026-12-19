const { constants } = require('node:fs');
const { copyFile, mkdtemp, readFile, rm, open } = require('node:fs/promises');
const { tmpdir } = require('node:os');
const { resolve, join } = require('node:path');
const { parseEnv } = require('node:util');
const { Client } = require('pg');
const {
  decryptBackup,
  validateBackup,
  runPg,
  pgEnvironment,
} = require('./local-backup.cjs');

const lockPublication = `
  INSERT INTO public."AutomationPolicy" (id, mode, "autoPublish", "emergencyStop", "officePaused", "updatedAt")
  VALUES ('owner', 'COPILOT', false, true, true, now())
  ON CONFLICT (id) DO UPDATE SET mode = 'COPILOT', "autoPublish" = false,
    "emergencyStop" = true, "officePaused" = true, "updatedAt" = now(), revision = "AutomationPolicy".revision + 1;
`;

async function main() {
  const [targetFile, input, confirmation] = process.argv.slice(2);
  if (!targetFile || !input || confirmation !== '--confirm-empty-offline-v2')
    throw new Error(
      'Usage: node restore-local.cjs TARGET.env TRUSTED_BACKUP --confirm-empty-offline-v2',
    );
  const { DATABASE_URL: url } = parseEnv(await readFile(targetFile, 'utf8'));
  const env = pgEnvironment(url);
  const target = new Client({
    connectionString: url,
    connectionTimeoutMillis: 5000,
  });
  const temporary = await mkdtemp(join(tmpdir(), 'aios-restoration-'));
  const archive = join(temporary, 'archive.dump');
  const sql = join(temporary, 'restore.sql');
  try {
    await target.connect();
    const {
      rows: [identity],
    } = await target.query(`
      SELECT current_database() AS name, current_schema() AS schema, r.rolsuper AS superuser
      FROM pg_roles r WHERE r.rolname = current_user
    `);
    const { rowCount } = await target.query(`
      SELECT 1 FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'public'
    `);
    if (
      identity.name !== 'ai_os_v2' ||
      identity.schema !== 'public' ||
      identity.superuser ||
      rowCount
    )
      throw new Error(
        'Restore requires an empty public schema in ai_os_v2 and a non-superuser database owner',
      );
    if (input.endsWith('.aios')) {
      // Read from stdin so the passphrase stays out of arguments and shell history.
      let passphrase = '';
      for await (const chunk of process.stdin) {
        passphrase += chunk.toString();
        if (passphrase.length > 1024) throw new Error('Invalid passphrase');
      }
      await decryptBackup(
        resolve(input),
        archive,
        passphrase.replace(/\r?\n$/, ''),
      );
    } else {
      await (await open(archive, 'wx', 0o600)).close();
      await copyFile(resolve(input), archive, constants.COPYFILE_FICLONE);
    }
    await validateBackup(archive);
    await (await open(sql, 'wx', 0o600)).close();
    await runPg(
      'pg_restore',
      ['--no-owner', '--no-privileges', '--file=' + sql, archive],
      env,
    );
    const script = await open(sql, 'a');
    try {
      await script.writeFile(lockPublication);
    } finally {
      await script.close();
    }
    await runPg(
      'psql',
      [
        '-X',
        '--no-password',
        '--single-transaction',
        '--set=ON_ERROR_STOP=1',
        '--file=' + sql,
      ],
      env,
    );
    console.log(
      'Restored into the empty database. Autonomous work and external delivery are paused.',
    );
  } finally {
    await target.end().catch(() => undefined);
    await rm(temporary, { recursive: true, force: true });
  }
}

main().catch((error) => {
  const message =
    /^(Usage:|Expected local|Restore requires|Invalid|Backup authentication|pg_restore |psql )/.test(
      error.message,
    )
      ? error.message
      : 'Restore could not initialize. Check the target configuration, permissions and database availability.';
  console.error(message);
  process.exitCode = 1;
});
