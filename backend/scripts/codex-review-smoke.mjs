import 'dotenv/config';

import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';

const exec = promisify(execFile);

async function main() {
  const token = process.env.OWNER_API_TOKEN;

  if (!token) {
    throw new Error('Owner token missing');
  }

  const response = await fetch(
    'http://127.0.0.1:3000/api/codex/quota',
    {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(60000),
    },
  );

  if (!response.ok) {
    throw new Error('Quota check failed');
  }

  const quota = await response.json();

  if (quota.allowed !== true) {
    console.log('DEFERRED:', quota.reason);
    return;
  }

  const workspace = await mkdtemp(join(tmpdir(), 'ai-os-review-'));

  try {
    await writeFile(
      join(workspace, 'example.ts'),
      `export function divide(a: number, b: number) {
  return a / b;
}
`,
    );

    const { stdout } = await exec(
      'codex',
      [
        'exec',
        '--ignore-user-config',
        '--strict-config',
        '--ephemeral',
        '--skip-git-repo-check',
        '--json',
        '-c', 'model_provider="openai"',
        '-c', 'approval_policy="never"',
        '-c', 'web_search="disabled"',
        '-c', 'features.apps=false',
        '-c', 'features.plugins=false',
        '-c', 'features.remote_plugin=false',
        '-c', 'default_permissions="ai_os_review"',
        '-c',
        'permissions.ai_os_review.filesystem={":minimal"="read",":workspace_roots"="read"}',
        '-c',
        'permissions.ai_os_review.network.enabled=false',
        'Review example.ts. Explain the division by zero risk and suggest a fix. Do not edit files.',
      ],
      {
        cwd: workspace,
        env: {
          HOME: homedir(),
          PATH: process.env.PATH,
          LANG: process.env.LANG ?? 'C.UTF-8',
        },
        timeout: 120000,
        killSignal: 'SIGKILL',
        maxBuffer: 1024 * 1024,
      },
    );

    const events = stdout
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));

    const completed = events.some((event) => event.type === 'turn.completed');
    const failed = events.some((event) => event.type === 'turn.failed');
    const messages = events
      .filter(
        (event) =>
          event.type === 'item.completed' &&
          event.item?.type === 'agent_message',
      )
      .map((event) => event.item.text);

    if (!completed || failed || !messages.length) {
      throw new Error('Review did not complete');
    }

    console.log('COMPLETED');
    console.log(messages.join('\n\n'));
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

main().catch((error) => {
  const reason = error?.killed
    ? 'Codex execution timed out'
    : error?.code === 'ETIMEDOUT'
      ? 'Codex execution timed out'
      : error?.code === 'ERR_ABORTED'
        ? 'Quota check timed out'
        : 'Review or quota check failed';
  console.error('Technical Agent test failed:', reason);
  process.exitCode = 1;
});
