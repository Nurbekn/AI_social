import { Injectable } from '@nestjs/common';
import { spawn } from 'node:child_process';
import { createInterface } from 'node:readline';
import { homedir } from 'node:os';
import { asRecord, evaluateCodexQuota } from './codex-quota';

@Injectable()
export class CodexService {
  private inFlight?: Promise<ReturnType<typeof evaluateCodexQuota>>;

  getQuota() {
    if (!this.inFlight) {
      this.inFlight = this.readQuota().finally(() => {
        this.inFlight = undefined;
      });
    }
    return this.inFlight;
  }

  private async readQuota() {
    const child = spawn('codex', ['app-server', '--listen', 'stdio://'], {
      cwd: homedir(),
      stdio: ['pipe', 'pipe', 'pipe'],
      env: {
        HOME: homedir(),
        PATH: process.env.PATH,
        LANG: process.env.LANG ?? 'C.UTF-8',
      },
    });

    const reader = createInterface({ input: child.stdout });
    let nextId = 0;
    let closed = false;
    const pending = new Map<
      number,
      {
        resolve: (value: unknown) => void;
        reject: (error: Error) => void;
        timer: ReturnType<typeof setTimeout>;
      }
    >();

    const failPending = (error: Error) => {
      closed = true;
      for (const entry of pending.values()) {
        clearTimeout(entry.timer);
        entry.reject(error);
      }
      pending.clear();
    };

    child.on('error', failPending);
    child.stdin.on('error', failPending);
    child.on('close', () => {
      failPending(new Error('Codex disconnected'));
    });
    child.stderr.resume();

    reader.on('line', (line) => {
      let message: Record<string, unknown> | null;
      try {
        const parsed: unknown = JSON.parse(line);
        message = asRecord(parsed);
      } catch {
        return;
      }
      if (!message || typeof message.id !== 'number' || 'method' in message) {
        return;
      }
      const entry = pending.get(message.id);
      if (!entry) return;
      clearTimeout(entry.timer);
      pending.delete(message.id);
      if ('error' in message) {
        entry.reject(new Error('Codex RPC failed'));
      } else {
        entry.resolve(message.result);
      }
    });

    const send = (message: unknown) => {
      child.stdin.write(JSON.stringify(message) + '\n');
    };

    const request = (method: string, params: unknown) => {
      return new Promise<unknown>((resolve, reject) => {
        if (closed) {
          reject(new Error('Codex unavailable'));
          return;
        }
        const id = ++nextId;
        const timer = setTimeout(() => {
          pending.delete(id);
          reject(new Error('Codex RPC timeout'));
        }, 15000);
        pending.set(id, { resolve, reject, timer });
        send({ id, method, params });
      });
    };

    try {
      await request('initialize', {
        clientInfo: { name: 'ai_os', title: 'AI OS', version: '0.1.0' },
      });
      send({ method: 'initialized' });
      const accountResult = asRecord(
        await request('account/read', { refreshToken: false }),
      );
      const account = asRecord(accountResult?.account);
      const limits = await request('account/rateLimits/read', {});
      return evaluateCodexQuota(account?.type, limits);
    } catch {
      return {
        ...evaluateCodexQuota(null, null),
        reason: 'CODEX_UNAVAILABLE',
      };
    } finally {
      reader.close();
      child.stdin.end();
      child.kill();
    }
  }
}
