import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { homedir } from 'node:os';
const exec = promisify(execFile);
@Injectable()
export class AntigravityService {
  private async command(args: string[]) {
    const result = await exec('agy', args, {
      cwd: homedir(),
      timeout: 30000,
      maxBuffer: 1024 * 1024,
      env: {
        HOME: homedir(),
        PATH: process.env.PATH,
        LANG: 'C.UTF-8',
        DBUS_SESSION_BUS_ADDRESS: process.env.DBUS_SESSION_BUS_ADDRESS,
        XDG_RUNTIME_DIR: process.env.XDG_RUNTIME_DIR,
      },
    });
    return result.stdout.trim();
  }
  async status() {
    let version: string;
    try {
      version = await this.command(['--version']);
    } catch {
      return { installed: false, connected: false, executionEnabled: false };
    }
    let connected = false;
    try {
      await this.command(['login', '--status']);
      connected = true;
    } catch {
      connected = false;
    }
    return { installed: true, connected, version, executionEnabled: false };
  }
  async models() {
    try {
      return { output: await this.command(['models']) };
    } catch {
      throw new ServiceUnavailableException(
        'Antigravity model discovery failed',
      );
    }
  }
  async quotaAvailable() {
    const blocked = {
      available: false,
      reserveVerified: false,
      executionAllowed: false,
    };

    try {
      const raw = await this.command(['usage', '--json']);
      const data = JSON.parse(raw) as {
        status?: unknown;
        command?: {
          name?: unknown;
          data?: {
            groups?: Array<{
              buckets?: Array<{
                id?: unknown;
                window?: unknown;
                remaining_fraction?: unknown;
                reset_time?: unknown;
              }>;
            }>;
          };
        };
      };

      if (data.status !== 'SUCCESS' || data.command?.name !== 'usage') {
        return blocked;
      }

      const groups = data.command?.data?.groups;

      if (!Array.isArray(groups)) {
        return blocked;
      }

      const buckets = groups.flatMap((group) =>
        Array.isArray(group.buckets) ? group.buckets : [],
      );

      const quota = buckets.find(
        (bucket) => bucket.id === 'gemini-weekly' && bucket.window === 'weekly',
      );

      const remaining = quota?.remaining_fraction;
      const resetTime = quota?.reset_time;
      const reset = typeof resetTime === 'string' ? Date.parse(resetTime) : NaN;

      if (
        typeof remaining !== 'number' ||
        !Number.isFinite(remaining) ||
        remaining < 0 ||
        remaining > 1 ||
        typeof resetTime !== 'string' ||
        !Number.isFinite(reset) ||
        reset <= Date.now()
      ) {
        return blocked;
      }

      return {
        available: true,
        reserveVerified: true,
        remainingPercent: remaining * 100,
        resetAt: resetTime,
        executionAllowed: false,
      };
    } catch {
      return blocked;
    }
  }
}
