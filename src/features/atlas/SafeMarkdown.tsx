import { useState, type ReactNode } from 'react';
import { Check, Copy } from 'lucide-react';

function CodeBlock({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      /* clipboard may be unavailable */
    }
  }

  return (
    <div className="atlas-code-block">
      <div className="atlas-code-header">
        <span>{language || 'code'}</span>
        <button type="button" className="atlas-code-copy" onClick={() => void copy()}>
          {copied ? <><Check size={13} /> Nusxalandi</> : <><Copy size={13} /> Nusxalash</>}
        </button>
      </div>
      <pre><code>{code}</code></pre>
    </div>
  );
}

function safeHttpUrl(raw: string): string | null {
  try {
    const parsed = new URL(raw);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.href : null;
  } catch {
    return null;
  }
}

function renderInline(text: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(`[^`\n]+`|\[[^\]\n]+\]\(https?:\/\/[^\s)]+\)|\*\*[^*\n]+\*\*|\*[^*\n]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(<code key={key++} className="atlas-inline-code">{token.slice(1, -1)}</code>);
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)$/.exec(token);
      const href = linkMatch ? safeHttpUrl(linkMatch[2]) : null;
      if (linkMatch && href) {
        nodes.push(
          <a key={key++} className="atlas-inline-link" href={href} target="_blank" rel="noopener noreferrer">
            {linkMatch[1]}
          </a>,
        );
      } else {
        nodes.push(token);
      }
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(<strong key={key++}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith('*') && token.endsWith('*')) {
      nodes.push(<em key={key++}>{token.slice(1, -1)}</em>);
    } else {
      nodes.push(token);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }
  return nodes;
}

export function SafeMarkdown({ text }: { text: string }) {
  const blocks: ReactNode[] = [];
  const segments = text.split(/(```[\w-]*\n[\s\S]*?```)/g);
  let blockKey = 0;

  for (const segment of segments) {
    if (!segment) continue;
    const fence = /^```([\w-]*)\n([\s\S]*?)```$/.exec(segment);
    if (fence) {
      blocks.push(<CodeBlock key={blockKey++} language={fence[1]} code={fence[2].replace(/\n$/, '')} />);
      continue;
    }

    const lines = segment.split('\n');
    let i = 0;
    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();
      if (!trimmed) {
        i++;
        continue;
      }

      const heading = /^(#{1,3})\s+(.+)$/.exec(trimmed);
      if (heading) {
        const level = heading[1].length;
        const content = renderInline(heading[2]);
        if (level === 1) blocks.push(<h3 key={blockKey++}>{content}</h3>);
        else if (level === 2) blocks.push(<h4 key={blockKey++}>{content}</h4>);
        else blocks.push(<h5 key={blockKey++}>{content}</h5>);
        i++;
        continue;
      }

      if (/^[-*•]\s+/.test(trimmed)) {
        const items: ReactNode[] = [];
        while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
          items.push(<li key={items.length}>{renderInline(lines[i].trim().replace(/^[-*•]\s+/, ''))}</li>);
          i++;
        }
        blocks.push(<ul key={blockKey++}>{items}</ul>);
        continue;
      }

      if (/^\d+\.\s+/.test(trimmed)) {
        const items: ReactNode[] = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          items.push(<li key={items.length}>{renderInline(lines[i].trim().replace(/^\d+\.\s+/, ''))}</li>);
          i++;
        }
        blocks.push(<ol key={blockKey++}>{items}</ol>);
        continue;
      }

      const paraLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() !== '' &&
        !/^(#{1,3}\s+|[-*•]\s+|\d+\.\s+)/.test(lines[i].trim())
      ) {
        paraLines.push(lines[i]);
        i++;
      }
      blocks.push(<p key={blockKey++}>{renderInline(paraLines.join('\n'))}</p>);
    }
  }

  return <div className="atlas-markdown">{blocks}</div>;
}
