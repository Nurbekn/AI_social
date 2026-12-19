import {
  adapters,
  eventDate,
  fingerprint,
  similarity,
} from './source-adapters';
import { publicIpv4, publicUrl } from './public-url';

const feed =
  '<rss version="2.0"><channel><title>Fixture</title><item><title>Tool release</title><link>https://reader.fixture.dev/item?utm_source=feed&amp;b=2&amp;a=1</link><description>Use the new SDK</description><pubDate>Wed, 16 Dec 2026 08:00:00 GMT</pubDate></item></channel></rss>';
const atom =
  '<feed xmlns="http://www.w3.org/2005/Atom"><title>Fixture</title><entry><title>Tool release</title><link href="https://reader.fixture.dev/item"/><updated>2026-12-16T08:00:00Z</updated><summary>Use the new SDK</summary></entry></feed>';
const record = (body: string) => ({
  status: 200 as const,
  body,
  contentType: 'application/xml',
});

describe('Public source adapter contracts', () => {
  it('parses RSS and Atom and preserves the original and canonical URL', async () => {
    const [entry] = await adapters.RSS.parse(
      record(feed),
      'https://reader.fixture.dev/feed',
    );
    expect(entry.originalUrl).toContain('utm_source');
    expect(entry.canonicalUrl).toBe('https://reader.fixture.dev/item?a=1&b=2');
    expect(entry.publishedAt?.toISOString()).toBe('2026-12-16T08:00:00.000Z');
    await expect(
      adapters.GITHUB_RELEASES.parse(
        record(atom),
        'https://github.com/fixture/tool/releases.atom',
      ),
    ).resolves.toHaveLength(1);
  });

  it('rejects external entities and formats that cannot be inspected', async () => {
    await expect(
      adapters.RSS.parse(
        record('<!DOCTYPE rss SYSTEM "file:///tmp/secret">' + feed),
        'https://reader.fixture.dev/feed',
      ),
    ).rejects.toThrow();
    await expect(
      adapters.PAGE.parse(record(feed), 'https://reader.fixture.dev/feed'),
    ).rejects.toThrow();
    const page = await adapters.PAGE.parse(
      {
        status: 200,
        contentType: 'text/html',
        body: '<title>Release notes</title><script>secret code</script><p>Documentation</p>',
      },
      'https://reader.fixture.dev/notes',
    );
    expect(page[0].summary).not.toContain('secret code');
  });

  it('calculates deterministic identity, similarity and strict local dates', () => {
    expect(fingerprint('TOOL: Release', 'New API.')).toBe(
      fingerprint('tool release', 'new api'),
    );
    expect(
      similarity(
        'Developer tools release notes',
        'Developer tools release notes and examples',
      ),
    ).toBeCloseTo(2 / 3);
    expect(eventDate('2026-02-30')).toBe(false);
    expect(eventDate('2026-12-16')).toBe(true);
  });

  it('rejects unsafe URLs, literal addresses and non-public DNS results', () => {
    for (const url of [
      'http://reader.fixture.dev',
      'https://127.0.0.1',
      'https://[::1]',
      'https://2130706433',
      'https://localhost.local',
      'https://reader.fixture.dev:444',
      'https://user:pass@reader.fixture.dev',
      'https://reader.fixture.dev/?X-Amz-Signature=secret',
      'https://instance.internal',
    ])
      expect(() => publicUrl(url)).toThrow();
    for (const address of [
      '127.0.0.1',
      '169.254.169.254',
      '100.71.0.1',
      '192.168.0.1',
      '172.31.3.4',
      '192.0.2.5',
      '198.19.1.7',
      '224.0.0.6',
      '::1',
    ])
      expect(publicIpv4(address)).toBe(false);
    expect(publicIpv4('8.8.8.8')).toBe(true);
  });
});
