import { spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

describe('Offline application HTTP suite', () => {
  it('passes all scenarios using the native Node module loader', () => {
    const result = spawnSync(
      process.execPath,
      [resolve(__dirname, 'app.e2e.cjs')],
      { stdio: ['ignore', 'inherit', 'inherit'], timeout: 90_000 },
    );
    if (result.error) throw result.error;
    if (result.status !== 0) {
      throw new Error(`Offline HTTP suite exited with ${result.status}`);
    }
  }, 100_000);
});
