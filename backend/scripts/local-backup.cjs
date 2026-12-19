const { spawn } = require('node:child_process');
const { mkdir, open, link, rename, lstat, rm } = require('node:fs/promises');
const { basename, join } = require('node:path');
const { createReadStream, createWriteStream } = require('node:fs');
const {
  createCipheriv,
  createDecipheriv,
  randomBytes,
  randomUUID,
  scrypt,
} = require('node:crypto');
const { promisify } = require('node:util');
const { pipeline } = require('node:stream/promises');
const derive = promisify(scrypt);

function pgEnvironment(connectionString) {
  const url = new URL(connectionString);
  if (
    !['postgresql:', 'postgres:'].includes(url.protocol) ||
    url.hostname !== '127.0.0.1' ||
    url.pathname !== '/ai_os_v2'
  )
    throw new Error('Expected local ai_os_v2 PostgreSQL database');
  return {
    PATH: process.env.PATH,
    LANG: 'C',
    PGHOST: url.hostname,
    PGPORT: url.port || '5432',
    PGDATABASE: 'ai_os_v2',
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGCONNECT_TIMEOUT: '5',
  };
}

function runPg(command, args, env) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      env,
      stdio: ['ignore', 'ignore', 'ignore'],
      timeout: 30 * 60 * 1000,
    });
    child.once('error', () =>
      reject(
        new Error(
          command + ' could not start. Install PostgreSQL client tools.',
        ),
      ),
    );
    child.once('exit', (code) => {
      if (code === 0) resolve();
      else
        reject(
          new Error(
            command +
              ' failed. Check the database connection, client version and available disk space.',
          ),
        );
    });
  });
}

async function validateBackup(file) {
  const stat = await lstat(file);
  if (!stat.isFile() || stat.size === 0)
    throw new Error('Backup is missing or empty');
  // Decode the complete archive into /dev/null. A list-only check would skip data blocks.
  await runPg('pg_restore', ['--file=/dev/null', '--', file], {
    PATH: process.env.PATH,
    LANG: 'C',
  });
}

async function createBackup(connectionString, directory, kind = 'manual') {
  const env = pgEnvironment(connectionString);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  if (!['manual', 'automatic'].includes(kind))
    throw new Error('Invalid backup type');
  const name =
    'ai-os-v2-' +
    kind +
    '-' +
    new Date().toISOString().replace(/[:.]/g, '-') +
    '-' +
    randomUUID() +
    '.dump';
  const file = join(directory, name);
  const temporary = file + '.partial';
  await (await open(temporary, 'wx', 0o600)).close();
  try {
    await runPg(
      'pg_dump',
      [
        '--no-password',
        '--format=custom',
        '--no-owner',
        '--no-privileges',
        '--file=' + temporary,
      ],
      env,
    );
    await validateBackup(temporary);
    await rename(temporary, file);
    return basename(file);
  } finally {
    await rm(temporary, { force: true });
  }
}

exports.createBackup = createBackup;
exports.validateBackup = validateBackup;

const signature = Buffer.from('AIOSBK01');
const headerBytes = signature.length + 16 + 12;
const tagBytes = 16;

async function encryptBackup(source, destination, passphrase) {
  const temporary = destination + '.' + randomUUID() + '.partial';
  const salt = randomBytes(16);
  const iv = randomBytes(12);
  const header = Buffer.concat([signature, salt, iv]);
  const cipher = createCipheriv(
    'aes-256-gcm',
    await derive(passphrase, salt, 32),
    iv,
  );
  cipher.setAAD(header);
  const file = await open(temporary, 'wx', 0o600);
  try {
    try {
      await file.writeFile(header);
    } finally {
      await file.close();
    }
    await pipeline(
      createReadStream(source),
      cipher,
      createWriteStream(temporary, { flags: 'a' }),
    );
    const complete = await open(temporary, 'a');
    try {
      await complete.writeFile(cipher.getAuthTag());
    } finally {
      await complete.close();
    }
    // An existing export is preserved, even if created while the dialog was open.
    await link(temporary, destination);
  } finally {
    await rm(temporary, { force: true });
  }
}

async function decryptBackup(source, destination, passphrase) {
  const file = await open(source, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size <= headerBytes + tagBytes)
      throw new Error('Invalid encrypted backup');
    const header = Buffer.alloc(headerBytes);
    const tag = Buffer.alloc(tagBytes);
    await file.read(header, 0, headerBytes, 0);
    await file.read(tag, 0, tagBytes, stat.size - tagBytes);
    if (!header.subarray(0, signature.length).equals(signature))
      throw new Error('Invalid encrypted backup');
    const key = await derive(
      passphrase,
      header.subarray(signature.length, signature.length + 16),
      32,
    );
    const decipher = createDecipheriv(
      'aes-256-gcm',
      key,
      header.subarray(signature.length + 16),
    );
    decipher.setAAD(header);
    decipher.setAuthTag(tag);
    try {
      await pipeline(
        file.createReadStream({
          start: headerBytes,
          end: stat.size - tagBytes - 1,
          autoClose: false,
        }),
        decipher,
        createWriteStream(destination, { mode: 0o600, flags: 'wx' }),
      );
    } catch {
      throw new Error(
        'Backup authentication failed. Check the passphrase and file integrity.',
      );
    }
  } finally {
    await file.close();
  }
}

exports.encryptBackup = encryptBackup;
exports.decryptBackup = decryptBackup;
exports.pgEnvironment = pgEnvironment;
exports.runPg = runPg;
