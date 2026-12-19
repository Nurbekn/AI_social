import Parser from 'rss-parser';
import { createHash } from 'node:crypto';
import { publicUrl } from './public-url';
import type { PublicResponse } from './public-fetch.service';

export interface CollectedArticle {
  originalUrl: string;
  canonicalUrl: string;
  title: string;
  summary: string;
  publishedAt: Date | null;
  mediaUrls: string[];
}

export interface SourceAdapter {
  parse(response: PublicResponse, source: string): Promise<CollectedArticle[]>;
}

export function plainText(value: string) {
  return value
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(
      /&(amp|lt|gt|quot|apos|nbsp);/g,
      (_, entity: string) =>
        ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' })[
          entity
        ] ?? ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

export function article(
  url: string,
  title: string,
  summary: string,
  publishedAt?: string,
  media?: string,
): CollectedArticle {
  const time = Date.parse(publishedAt ?? '');
  let mediaUrls: string[] = [];
  if (media) {
    try {
      mediaUrls = [publicUrl(media).href];
    } catch {
      /* Optional feed attachment. */
    }
  }
  return {
    originalUrl: url,
    canonicalUrl: publicUrl(url, true).href,
    title: plainText(title).slice(0, 300),
    summary: plainText(summary).slice(0, 2000),
    publishedAt: Number.isFinite(time) ? new Date(time) : null,
    mediaUrls,
  };
}

const parser = new Parser();
const feed: SourceAdapter = {
  async parse({ body }, source) {
    if (
      /<!DOCTYPE|<!ENTITY/i.test(body) ||
      !/<(?:rss|feed|rdf:RDF)(?:\s|>)/i.test(body)
    )
      throw new Error('Unsupported feed document');
    const parsed = await parser.parseString(body);
    return parsed.items.slice(0, 30).flatMap((item) => {
      if (!item.title || !item.link) return [];
      try {
        const record = article(
          new URL(item.link, source).href,
          item.title,
          item.contentSnippet ?? item.summary ?? '',
          item.isoDate,
          item.enclosure?.url,
        );
        return record.title ? [record] : [];
      } catch {
        return [];
      }
    });
  },
};

const page: SourceAdapter = {
  parse({ contentType, body }, source) {
    if (!/^text\/(html|plain)(?:;|$)/i.test(contentType))
      return Promise.reject(
        new Error('Only public HTML or plain text is supported'),
      );
    const title =
      body.match(/<title\b[^>]*>([^<]{1,1000})<\/title\s*>/i)?.[1] ??
      (/^text\/plain/i.test(contentType)
        ? body.split('\n')[0]?.slice(0, 300)
        : undefined);
    if (!title || !plainText(title))
      return Promise.reject(new Error('Source page title unavailable'));
    return Promise.resolve([article(source, title, body)]);
  },
};

export const adapters = {
  RSS: feed,
  PAGE: page,
  GITHUB_RELEASES: feed,
} satisfies Record<string, SourceAdapter>;

export function words(value: string) {
  return new Set(
    value
      .toLowerCase()
      .normalize('NFKC')
      .match(/[\p{L}\p{N}]{2,}/gu) ?? [],
  );
}

export function fingerprint(title: string, summary: string) {
  return createHash('sha256')
    .update(
      [title, summary]
        .map((value) =>
          value
            .toLowerCase()
            .normalize('NFKC')
            .replace(/[^\p{L}\p{N}]+/gu, ' ')
            .trim(),
        )
        .join('\n'),
    )
    .digest('hex');
}

export function similarity(left: string, right: string) {
  const a = words(left),
    b = words(right);
  if (a.size < 3 || b.size < 3)
    return left.trim().toLowerCase() === right.trim().toLowerCase() ? 1 : 0;
  const shared = [...a].filter((word) => b.has(word)).length;
  return shared / (a.size + b.size - shared);
}

export function eventDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0, 10) === value;
}
