export function normalizeChannelHandle(handle?: string | null): string | null {
  if (!handle) return null;
  const trimmed = handle.trim();
  if (!trimmed || /^-?\d+$/.test(trimmed)) return null;
  const urlMatch = trimmed.match(/^(?:https?:\/\/)?(?:t\.me|telegram\.me)\/(?:s\/)?([a-zA-Z][a-zA-Z0-9_]{2,31})\/?$/i);
  const raw = urlMatch ? urlMatch[1] : trimmed.replace(/^@/, '');
  return /^[a-zA-Z][a-zA-Z0-9_]{2,31}$/.test(raw) ? `@${raw}` : null;
}

export function channelFooterFor(handle?: string | null): string {
  const normalized = normalizeChannelHandle(handle);
  return normalized ? `\n\n📲 ${normalized}` : '';
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const SIMPLE_TAGS = new Set(['b', 'i', 'u', 's', 'tg-spoiler', 'code']);

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function escapeHtmlText(text: string): string {
  return text
    .replace(/&(?!amp;|lt;|gt;|quot;)/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function safeHref(raw: string): string | null {
  try {
    const unescaped = raw.replace(/&amp;/g, '&').trim();
    const parsed = new URL(unescaped);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

export function sanitizeTelegramHtml(input: string): string {
  const tokenRe = /(<\/?[a-zA-Z][^<>]*>)|([^<]+|<)/g;
  const openStack: string[] = [];
  let out = '';
  let match: RegExpExecArray | null;

  while ((match = tokenRe.exec(input)) !== null) {
    const [, tagToken, textToken] = match;
    if (textToken !== undefined) {
      out += escapeHtmlText(textToken);
      continue;
    }

    const simpleOpen = /^<(b|i|u|s|tg-spoiler|code)\s*>$/i.exec(tagToken);
    if (simpleOpen) {
      const name = simpleOpen[1].toLowerCase();
      openStack.push(name);
      out += `<${name}>`;
      continue;
    }

    const anchorOpen = /^<a\s+href=(?:"([^"]+)"|'([^']+)')\s*>$/i.exec(tagToken);
    if (anchorOpen) {
      const href = safeHref(anchorOpen[1] ?? anchorOpen[2] ?? '');
      if (href) {
        openStack.push('a');
        out += `<a href="${escapeAttr(href)}">`;
      } else {
        out += escapeHtmlText(tagToken);
      }
      continue;
    }

    const closeMatch = /^<\/(b|i|u|s|tg-spoiler|code|a)\s*>$/i.exec(tagToken);
    if (closeMatch) {
      const name = closeMatch[1].toLowerCase();
      const idx = openStack.lastIndexOf(name);
      if (idx !== -1) {
        while (openStack.length > idx) {
          const popped = openStack.pop()!;
          out += `</${popped}>`;
        }
      }
      continue;
    }

    if (/^<br\s*\/?>$/i.test(tagToken)) {
      out += '\n';
      continue;
    }

    // Escape any disallowed tag or stray angle brackets as literal text.
    out += escapeHtmlText(tagToken);
  }

  while (openStack.length > 0) {
    out += `</${openStack.pop()!}>`;
  }
  return out;
}

export function stripTelegramHtml(input: string): string {
  return input
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/?(?:b|i|u|s|tg-spoiler|code|a)(?:\s+[^>]*)?>/gi, '')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&');
}

export function hasChannelFooter(text: string, handle?: string | null): boolean {
  const normalized = normalizeChannelHandle(handle);
  if (!normalized) return false;
  const bare = escapeRegExp(normalized.slice(1));
  return new RegExp(`@${bare}\\b|t\\.me\\/${bare}\\b`, 'i').test(text);
}

export function stripTrailingChannelFooter(text: string, handle?: string | null): string {
  const normalized = normalizeChannelHandle(handle);
  if (!normalized) return text.trim();
  const bare = escapeRegExp(normalized.slice(1));
  return text
    .replace(
      new RegExp(`\\s*(?:📲\\s*)?(?:<a\\s+href="https?:\\/\\/t\\.me\\/${bare}"[^>]*>)?@${bare}(?:<\\/a>)?\\s*$`, 'i'),
      '',
    )
    .trim();
}

export function appendChannelFooter(text: string, handle?: string | null): string {
  const trimmed = text.trim();
  const footer = channelFooterFor(handle);
  if (!trimmed || !footer || hasChannelFooter(trimmed, handle)) return trimmed;
  return `${trimmed}${footer}`;
}

function closingTagsFor(stack: readonly string[]): string {
  let result = '';
  for (let i = stack.length - 1; i >= 0; i -= 1) {
    result += `</${stack[i]}>`;
  }
  return result;
}

export function truncateTelegramHtml(input: string, maxLength: number): string {
  if (maxLength <= 0) return '';
  const safe = sanitizeTelegramHtml(input);
  if (safe.length <= maxLength) return safe;
  if (maxLength <= 3) return stripTelegramHtml(safe).slice(0, maxLength);

  // Tokenize into HTML tags, HTML entities, whitespace runs, or single characters.
  const unitRe = /(<[^<>]+>)|(&(?:amp|lt|gt|quot);)|(\s+)|([^<&\s])/g;
  const openStack: string[] = [];
  let out = '';
  let bestWordOut = '';
  let bestWordStack: string[] = [];
  let bestSentenceOut = '';
  let bestSentenceStack: string[] = [];
  const minSentenceLen = Math.floor(maxLength * 0.65);

  let match: RegExpExecArray | null;
  while ((match = unitRe.exec(safe)) !== null) {
    const [unit, tag] = match;
    const nextStack = [...openStack];
    if (tag) {
      const open = /^<(b|i|u|s|tg-spoiler|code|a)(?:\s|>)/i.exec(tag);
      const close = /^<\/(b|i|u|s|tg-spoiler|code|a)>/i.exec(tag);
      if (open && (SIMPLE_TAGS.has(open[1].toLowerCase()) || open[1].toLowerCase() === 'a')) {
        nextStack.push(open[1].toLowerCase());
      } else if (close) {
        const idx = nextStack.lastIndexOf(close[1].toLowerCase());
        if (idx !== -1) nextStack.splice(idx);
      }
    }
    const closingLen = closingTagsFor(nextStack).length;
    if (out.length + unit.length + closingLen + 3 > maxLength) {
      break;
    }

    if (match[3] && out.length > 0) {
      bestWordOut = out;
      bestWordStack = [...openStack];
    }

    out += unit;
    openStack.length = 0;
    openStack.push(...nextStack);

    if (!tag && (unit === '.' || unit === '!' || unit === '?') && out.length >= minSentenceLen) {
      const nextChar = safe[unitRe.lastIndex];
      if (!nextChar || /\s|</.test(nextChar)) {
        bestSentenceOut = out;
        bestSentenceStack = [...openStack];
      }
    }
  }

  if (bestSentenceOut && bestSentenceOut.length + closingTagsFor(bestSentenceStack).length <= maxLength) {
    return `${bestSentenceOut.trimEnd()}${closingTagsFor(bestSentenceStack)}`;
  }

  const chosenOut = (bestWordOut || out)
    .replace(/\s+https?:\/\/\S*$/iu, '')
    .replace(/[,;:\-–—\s]+$/u, '');
  const chosenStack = bestWordOut ? bestWordStack : openStack;
  const suffix = `${closingTagsFor(chosenStack)}`;
  const withEllipsis = `${chosenOut}...${suffix}`;
  if (withEllipsis.length <= maxLength) return withEllipsis;
  return `${out}${closingTagsFor(openStack)}`.slice(0, maxLength);
}
