import { Injectable } from '@nestjs/common';
import { Resolver } from 'node:dns/promises';
import { request } from 'node:https';
import { publicIpv4, publicUrl } from './public-url';

export interface PublicResponse {
  status: 200 | 304;
  contentType: string;
  body: string;
  etag?: string;
  lastModified?: string;
}

@Injectable()
export class PublicFetchService {
  async read(
    input: string,
    headers: Partial<
      Record<'If-None-Match' | 'If-Modified-Since', string>
    > = {},
  ): Promise<PublicResponse> {
    const response = await this.download(input, 1024 * 1024, headers);
    return { ...response, body: response.body.toString('utf8') };
  }

  async readImage(input: string): Promise<Buffer> {
    const response = await this.download(input, 8 * 1024 * 1024, {}, true);
    return response.body;
  }

  private async download(
    input: string,
    maxBytes: number,
    headers: Partial<Record<'If-None-Match' | 'If-Modified-Since', string>>,
    image = false,
  ): Promise<Omit<PublicResponse, 'body'> & { body: Buffer }> {
    const url = publicUrl(input);
    const signal = AbortSignal.timeout(12000);
    const resolved = await new Resolver({ timeout: 3000, tries: 1 }).resolve4(
      url.hostname,
    );
    if (
      signal.aborted ||
      !resolved.length ||
      resolved.some((address) => !publicIpv4(address))
    )
      throw new Error('Source did not resolve to a public IPv4 address');
    const [address] = resolved;
    // Connect only to the vetted address. TLS still verifies the original hostname.
    return new Promise((resolve, reject) => {
      const req = request(
        {
          hostname: address,
          servername: url.hostname,
          path: url.pathname + url.search,
          port: 443,
          rejectUnauthorized: true,
          agent: false,
          signal,
          headers: {
            Host: url.hostname,
            'User-Agent': 'AI-OS-V2-Research/1.0',
            'Accept-Encoding': 'identity',
            ...(headers['If-None-Match']
              ? { 'If-None-Match': headers['If-None-Match'] }
              : {}),
            ...(headers['If-Modified-Since']
              ? { 'If-Modified-Since': headers['If-Modified-Since'] }
              : {}),
          },
        },
        (response) => {
          response.on('error', reject);
          const status = response.statusCode;
          const contentType = response.headers['content-type'] ?? '';
          if (
            (status !== 200 && status !== 304) ||
            (image &&
              (status !== 200 ||
                !/^image\/(?:png|jpeg|webp)(?:;|$)/i.test(contentType))) ||
            (status === 200 &&
              response.headers['content-encoding'] &&
              response.headers['content-encoding'] !== 'identity')
          ) {
            response.destroy();
            reject(
              new Error(
                'Source returned an unsupported status, redirect or encoding',
              ),
            );
            return;
          }
          const chunks: Buffer[] = [];
          let size = 0;
          response.on('data', (chunk: Buffer) => {
            size += chunk.length;
            if (size > maxBytes) {
              response.destroy(
                new Error('Source response exceeded the size limit'),
              );
              return;
            }
            chunks.push(chunk);
          });
          response.on('end', () =>
            resolve({
              status,
              body: Buffer.concat(chunks),
              contentType: response.headers['content-type'] ?? '',
              etag: response.headers.etag,
              lastModified: response.headers['last-modified'],
            }),
          );
        },
      );
      req.on('error', reject);
      req.end();
    });
  }
}
