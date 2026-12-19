import { isIP } from 'node:net';

export function publicUrl(input: string, canonical = false): URL {
  const url = new URL(input);
  if (
    input.length > 2000 ||
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    isIP(url.hostname.replace(/^\[|\]$/g, '')) ||
    !/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{1,62}$/.test(
      url.hostname,
    ) ||
    /\.(local|localhost|internal|test|invalid|example|onion|lan|corp)$/.test(
      url.hostname,
    )
  )
    throw new Error('A public HTTPS hostname is required');
  if (
    [...url.searchParams.keys()].some((key) =>
      /^(key|api[_-]?key|access[_-]?token|token|signature|authorization|password|secret|x-amz-.+)$/i.test(
        key,
      ),
    )
  )
    throw new Error('Credential-bearing URLs are unavailable');
  url.hash = '';
  if (canonical) {
    for (const key of [...url.searchParams.keys()]) {
      if (/^(utm_.+|fbclid|gclid|mc_cid|mc_eid)$/i.test(key))
        url.searchParams.delete(key);
    }
    url.searchParams.sort();
  }
  return url;
}

export function publicIpv4(address: string) {
  if (isIP(address) !== 4) return false;
  const [a, b, c] = address.split('.').map(Number);
  return (
    a > 0 &&
    a < 224 &&
    a !== 10 &&
    a !== 127 &&
    !(a === 100 && b >= 64 && b <= 127) &&
    !(a === 169 && b === 254) &&
    !(a === 172 && b >= 16 && b <= 31) &&
    !(
      a === 192 &&
      (b === 168 || (b === 0 && [0, 2].includes(c)) || (b === 88 && c === 99))
    ) &&
    !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) &&
    !(a === 203 && b === 0 && c === 113)
  );
}
