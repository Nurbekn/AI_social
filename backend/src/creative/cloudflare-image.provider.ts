import { Logger } from '@nestjs/common';
import type { ImageProvider } from './image-generation.service';
import { imageByteLimit } from './image-normalization';

type Subscription = {
  state?: string;
  price?: number;
  rate_plan?: {
    id?: string;
    public_name?: string;
    is_contract?: boolean;
    sets?: string[];
  };
};

export class CloudflareImageProvider implements ImageProvider {
  private readonly logger = new Logger(CloudflareImageProvider.name);
  readonly name = 'cloudflare';
  readonly model = '@cf/black-forest-labs/flux-1-schnell';
  readonly localFallback = true;

  private configuration() {
    const account = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
    const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
    if (!account || !/^[a-f0-9]{32}$/i.test(account) || !token) return null;
    return {
      url: `https://api.cloudflare.com/client/v4/accounts/${account}`,
      headers: { Authorization: `Bearer ${token}` },
    };
  }

  private async verifiedFreePlan(config: NonNullable<ReturnType<CloudflareImageProvider['configuration']>>, signal: AbortSignal) {
    try {
      const response = await fetch(config.url + '/subscriptions', {
        headers: config.headers, redirect: 'error', signal,
      });
      if (!response.ok) {
        this.logger.warn(`Cloudflare free-tier check failed: HTTP ${response.status} on /subscriptions (falling back to local graphic)`);
        return false;
      }
      const payload = await response.json() as {
        success?: boolean;
        result?: Subscription[];
        result_info?: { total_count?: number; total_pages?: number; page?: number };
      };
      if (payload.success !== true || !Array.isArray(payload.result) ||
        (payload.result_info?.total_count ?? 0) > payload.result.length ||
        (payload.result_info?.total_pages ?? 1) > 1 ||
        (payload.result_info?.page ?? 1) !== 1) {
        this.logger.warn(
          `Cloudflare free-tier check failed: unexpected subscriptions payload (success=${String(payload.success)}, count=${Array.isArray(payload.result) ? payload.result.length : 'non-array'}, total=${payload.result_info?.total_count ?? 'n/a'}, pages=${payload.result_info?.total_pages ?? 'n/a'})`,
        );
        return false;
      }
      const active = payload.result.filter(({ state }) =>
        !['Cancelled', 'Failed', 'Expired'].includes(state ?? ''),
      );
      const summary = active
        .map((item) => `${item.rate_plan?.public_name ?? 'unknown'}:${item.state ?? 'unknown'}`)
        .join(', ') || 'none';

      const paidWorkers = active.find(({ price, rate_plan }) => {
        const text = [rate_plan?.id, rate_plan?.public_name, ...(rate_plan?.sets ?? [])].join(' ');
        if (!/workers/i.test(text)) return false;
        const isFreeWorkers = /^(?:Cloudflare )?Workers Free(?: Plan)?$/i.test(rate_plan?.public_name ?? '');
        return !isFreeWorkers || (typeof price === 'number' && price > 0) || rate_plan?.is_contract === true;
      });
      if (paidWorkers) {
        this.logger.warn(
          `Cloudflare free-tier check blocked: paid/non-free Workers subscription detected (plan="${paidWorkers.rate_plan?.public_name ?? 'n/a'}", state=${paidWorkers.state ?? 'n/a'}, price=${paidWorkers.price ?? 'n/a'})`,
        );
        return false;
      }

      const validFreeStates = new Set(['Provisioned', 'Paid', 'Active']);
      const freeMatch = active.find(({ state, price, rate_plan }) => {
        const name = rate_plan?.public_name ?? '';
        const isFreeName = /^(?:Cloudflare )?(?:Workers )?Free(?: Plan)?$/i.test(name);
        const isZeroPrice = price === undefined || price === 0;
        return isFreeName && validFreeStates.has(state ?? '') && isZeroPrice && rate_plan?.is_contract !== true;
      });
      if (!freeMatch) {
        this.logger.warn(`Cloudflare free-tier check failed: no verified free plan found (${summary})`);
        return false;
      }
      return true;
    } catch (error) {
      this.logger.warn(`Cloudflare free-tier check error: ${error instanceof Error ? error.message : String(error)}`);
      return false;
    }
  }

  async entitlement() {
    const config = this.configuration();
    if (!config) {
      const hasAccount = Boolean(process.env.CLOUDFLARE_ACCOUNT_ID?.trim());
      const hasToken = Boolean(process.env.CLOUDFLARE_API_TOKEN?.trim());
      if (hasAccount || hasToken) {
        this.logger.warn(`Cloudflare config incomplete or invalid account ID format (accountSet=${hasAccount}, tokenSet=${hasToken})`);
      }
    }
    const verified = config !== null && await this.verifiedFreePlan(config, AbortSignal.timeout(5_000));
    return {
      verified,
      funding: 'free' as const,
      paidOveragePossible: !verified,
      maxRequestsPerHour: 20,
    };
  }

  async generate({ prompt, signal }: Parameters<ImageProvider['generate']>[0]): Promise<Buffer> {
    const config = this.configuration();
    if (!config || !(await this.verifiedFreePlan(config, AbortSignal.any([signal, AbortSignal.timeout(5_000)])))) {
      throw new Error('Cloudflare Workers Free plan could not be verified.');
    }
    signal.throwIfAborted();
    const text = Array.from(prompt.trim()).slice(0, 900).join('');
    if (!text) throw new Error('Cloudflare requires an image prompt.');
    const response = await fetch(`${config.url}/ai/run/${this.model}`, {
      method: 'POST',
      headers: { ...config.headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prompt: text, steps: process.env.CLOUDFLARE_IMAGE_STEPS === '6' ? 6 : 4 }),
      redirect: 'error',
      signal,
    });
    if (!response.ok) throw new Error(`Cloudflare image request failed (HTTP ${response.status}).`);
    const payload = await response.json() as { success?: boolean; result?: { image?: string } };
    const image = payload.result?.image;
    if (payload.success !== true || typeof image !== 'string' || !image ||
      image.length > Math.ceil(imageByteLimit / 3) * 4 || image.length % 4 === 1 ||
      !/^[A-Za-z0-9+/]+={0,2}$/u.test(image)) {
      throw new Error('Cloudflare returned no valid base64 image.');
    }
    const bytes = Buffer.from(image, 'base64');
    if (!bytes.length || bytes.length > imageByteLimit)
      throw new Error('Cloudflare image exceeded the allowed size.');
    return bytes;
  }
}
