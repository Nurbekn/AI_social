export interface TelegramPublicPostMetrics {
  messageId: string;
  views: number | null;
  reactions: number | null;
  comments: number | null;
}

/**
 * Extract a public Telegram channel username (without leading @) from a target
 * such as "@tech_tunez", "tech_tunez", or "https://t.me/tech_tunez".
 * Returns null for private numeric chat IDs (e.g. "-100123456789").
 */
export function extractTelegramPublicUsername(target: string | null | undefined): string | null {
  if (!target) return null;
  const trimmed = target.trim();
  if (!trimmed || /^-?\d+$/.test(trimmed)) return null;
  const urlMatch = trimmed.match(/^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/(?:s\/)?([a-zA-Z][a-zA-Z0-9_]{3,31})\/?$/i);
  if (urlMatch) return urlMatch[1];
  const handle = trimmed.startsWith('@') ? trimmed.slice(1) : trimmed;
  return /^[a-zA-Z][a-zA-Z0-9_]{3,31}$/.test(handle) ? handle : null;
}

/**
 * Extract a Telegram message ID (digits) from various stored externalId formats:
 * "42", "-100123456:42", "chat:42", "https://t.me/tech_tunez/42", "42,43", "msg_42".
 */
export function extractTelegramMessageId(externalId: string | null | undefined): string | null {
  if (!externalId) return null;
  const trimmed = externalId.trim();
  if (!trimmed) return null;
  if (/^\d+$/.test(trimmed)) return trimmed;
  const urlMatch = trimmed.match(/(?:t\.me|telegram\.me)\/(?:s\/)?(?:c\/\d+|[a-zA-Z0-9_]+)\/(\d+)/i);
  if (urlMatch) return urlMatch[1];
  const colonMatch = trimmed.match(/:(\d+)$/);
  if (colonMatch) return colonMatch[1];
  const listMatch = trimmed.match(/^(\d+)(?:,\d+)+$/);
  if (listMatch) return listMatch[1];
  const trailingMatch = trimmed.match(/(?:^|[_/#-])(\d+)$/);
  return trailingMatch ? trailingMatch[1] : null;
}

/**
 * Parse compact metric strings like "452", "1.2K", "3.4M", "1 234", "1,234" into integers.
 */
export function parseCompactCount(raw: string | null | undefined): number | null {
  if (!raw) return null;
  const cleaned = raw.replace(/\s+/g, '').replace(/,/g, '').trim();
  if (!cleaned) return null;
  const match = cleaned.match(/^(\d+(?:\.\d+)?)([kKmM])?$/);
  if (!match) return null;
  const base = Number(match[1]);
  if (!Number.isFinite(base) || base < 0) return null;
  const suffix = match[2]?.toUpperCase();
  const multiplier = suffix === 'M' ? 1_000_000 : suffix === 'K' ? 1_000 : 1;
  const rounded = Math.round(base * multiplier);
  return rounded >= 0 && rounded <= 2_147_483_647 ? rounded : null;
}

/**
 * Safely parse post views, reactions, and comments from https://t.me/s/<username> HTML.
 * Returns a map keyed by Telegram messageId string (e.g. "42").
 */
export function parseTelegramPublicChannelHtml(
  html: string,
  expectedUsername?: string,
): Map<string, TelegramPublicPostMetrics> {
  const results = new Map<string, TelegramPublicPostMetrics>();
  if (!html || typeof html !== 'string') return results;

  const expectedLower = expectedUsername?.toLowerCase();
  // Split HTML into message chunks starting at each data-post="username/123"
  const postMarker = /data-post="([a-zA-Z0-9_]+)\/(\d+)"/g;
  const matches: Array<{ username: string; messageId: string; index: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = postMarker.exec(html)) !== null) {
    matches.push({ username: m[1], messageId: m[2], index: m.index });
  }

  for (let i = 0; i < matches.length; i++) {
    const current = matches[i];
    if (expectedLower && current.username.toLowerCase() !== expectedLower) continue;
    const end = i + 1 < matches.length ? matches[i + 1].index : html.length;
    const chunk = html.slice(current.index, end);

    const viewsMatch = chunk.match(/class="tgme_widget_message_views"[^>]*>([^<]+)</i);
    const views = parseCompactCount(viewsMatch?.[1]);

    // Sum all reaction pill counts inside tgme_reaction spans
    let reactionsSum = 0;
    let hasReactions = false;
    const reactionRegex = /class="tgme_reaction[^"]*"[^>]*>([\s\S]*?)<\/span>/gi;
    let r: RegExpExecArray | null;
    while ((r = reactionRegex.exec(chunk)) !== null) {
      const innerText = r[1].replace(/<[^>]+>/g, ' ').trim();
      const countToken = innerText.match(/(\d+(?:[.,]\d+)?[kKmM]?)\s*$/);
      const parsed = parseCompactCount(countToken?.[1]);
      if (parsed !== null) {
        reactionsSum += parsed;
        hasReactions = true;
      }
    }

    // Optional linked-discussion comments count
    let comments: number | null = null;
    const repliesMatch = chunk.match(/class="tgme_widget_message_replies[^"]*"[^>]*>([\s\S]*?)<\/a>/i);
    if (repliesMatch) {
      const text = repliesMatch[1].replace(/<[^>]+>/g, ' ').trim();
      const numMatch = text.match(/(\d+(?:[.,]\d+)?[kKmM]?)/);
      comments = parseCompactCount(numMatch?.[1]);
    }

    if (views !== null || hasReactions || comments !== null) {
      results.set(current.messageId, {
        messageId: current.messageId,
        views,
        reactions: hasReactions ? reactionsSum : null,
        comments,
      });
    }
  }

  return results;
}

/**
 * Find the smallest numeric message ID in a t.me/s HTML page to support 1-page pagination (?before=<id>).
 */
export function parseOldestTelegramMessageId(
  html: string,
  expectedUsername?: string,
): string | null {
  if (!html) return null;
  const expectedLower = expectedUsername?.toLowerCase();
  const postMarker = /data-post="([a-zA-Z0-9_]+)\/(\d+)"/g;
  let oldest: number | null = null;
  let m: RegExpExecArray | null;
  while ((m = postMarker.exec(html)) !== null) {
    if (expectedLower && m[1].toLowerCase() !== expectedLower) continue;
    const id = Number(m[2]);
    if (Number.isSafeInteger(id) && (oldest === null || id < oldest)) {
      oldest = id;
    }
  }
  return oldest !== null ? String(oldest) : null;
}

export interface TelegramPublicChannelProfile {
  username: string;
  title: string | null;
  bio: string | null;
  subscribers: number | null;
  posts: string[];
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/**
 * Parse public channel metadata (title, bio, subscribers) and up to 30 recent post texts
 * from https://t.me/s/<username> HTML for Brand DNA analysis.
 */
export function parseTelegramPublicChannelProfile(
  html: string,
  username: string,
): TelegramPublicChannelProfile {
  const empty: TelegramPublicChannelProfile = {
    username,
    title: null,
    bio: null,
    subscribers: null,
    posts: [],
  };
  if (!html || typeof html !== 'string') return empty;

  const titleMatch = html.match(
    /class="tgme_channel_info_header_title"[^>]*>([\s\S]*?)<\/div>/i,
  );
  const title = titleMatch ? decodeHtmlEntities(titleMatch[1]) || null : null;

  const bioMatch = html.match(
    /class="tgme_channel_info_description"[^>]*>([\s\S]*?)<\/div>/i,
  );
  const bio = bioMatch ? decodeHtmlEntities(bioMatch[1]) || null : null;

  const subMatch = html.match(
    /class="counter_value"[^>]*>([^<]+)<\/span>\s*<span[^>]*class="counter_type"[^>]*>\s*subscribers?/i,
  ) ?? html.match(/class="tgme_channel_info_counter"[^>]*>[\s\S]*?<span[^>]*class="counter_value"[^>]*>([^<]+)</i);
  const subscribers = parseCompactCount(subMatch?.[1]);

  const posts: string[] = [];
  const textRe = /class="tgme_widget_message_text[^"]*"[^>]*>([\s\S]*?)<\/div>/gi;
  let match: RegExpExecArray | null;
  while ((match = textRe.exec(html)) !== null) {
    const cleaned = decodeHtmlEntities(match[1]);
    if (cleaned.length >= 15) {
      posts.push(cleaned.slice(0, 700));
    }
  }

  return {
    username,
    title,
    bio,
    subscribers,
    posts: posts.slice(-30),
  };
}
