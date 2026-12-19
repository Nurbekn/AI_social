import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { homedir } from 'node:os';

const child = spawn(
  'codex',
  ['app-server', '--listen', 'stdio://'],
  {
    cwd: homedir(),
    stdio: ['pipe', 'pipe', 'pipe'],
    env: {
      HOME: homedir(),
      PATH: process.env.PATH,
      LANG: process.env.LANG ?? 'C.UTF-8',
    },
  },
);

let requestId = 0;
const pending = new Map();

const reader = createInterface({
  input: child.stdout,
});

reader.on('line', (line) => {
  let message;

  try {
    message = JSON.parse(line);
  } catch {
    return;
  }

  if (!pending.has(message.id)) return;

  const request = pending.get(message.id);
  pending.delete(message.id);

  clearTimeout(request.timer);

  if (message.error) {
    request.reject(
      new Error(`RPC error: ${message.error.code}`),
    );
  } else {
    request.resolve(message.result);
  }
});

function send(message) {
  child.stdin.write(
    JSON.stringify(message) + '\n',
  );
}

function request(method, params) {
  return new Promise((resolve, reject) => {
    const id = ++requestId;

    const timer = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`${method}: timeout`));
    }, 15000);

    pending.set(id, {
      resolve,
      reject,
      timer,
    });

    send({
      id,
      method,
      params,
    });
  });
}

function rejectPending(error) {
  for (const item of pending.values()) {
    clearTimeout(item.timer);
    item.reject(error);
  }

  pending.clear();
}

child.on('error', rejectPending);

child.on('exit', () => {
  rejectPending(new Error('Codex process exited'));
});

child.stderr.resume();

async function main() {
  try {
    await request('initialize', {
      clientInfo: {
        name: 'ai_os',
        title: 'AI OS',
        version: '0.1.0',
      },
    });

    send({ method: 'initialized' });

    console.log('Connection: OK');

    const result = await request(
      'account/read',
      { refreshToken: false },
    );

    console.log(
      'Account:',
      JSON.stringify({
        type: result.account?.type ?? null,
        planType: result.account?.planType ?? null,
      }),
    );

    try {
      const limits = await request(
        'account/rateLimits/read',
        {},
      );

      console.log(
        'Rate limits:',
        JSON.stringify(limits, null, 2),
      );
    } catch {
      console.log('Rate limits: unavailable');
    }
  } catch (error) {
    console.error('Probe failed:', error.message);
    process.exitCode = 1;
  } finally {
    reader.close();
    child.stdin.end();
    child.kill();
  }
}

await main();
