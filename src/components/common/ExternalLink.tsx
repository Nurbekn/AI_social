import type { AnchorHTMLAttributes } from 'react';

export function ExternalLink({ href, ...props }: AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  let url: URL;
  try { url = new URL(href); }
  catch { return <span>{props.children}</span>; }
  if (url.protocol !== 'https:' || url.username || url.password) return <span>{props.children}</span>;
  return <a {...props} href={url.href} target="_blank" rel="noopener noreferrer" />;
}
