jest.mock('../database/database.service', () => ({ DatabaseService: class {} }));
jest.mock('../content/content.service', () => ({ ContentService: class {} }));
jest.mock('../publishing/integration-targets', () => ({}));

jest.mock('node:fs/promises', () => ({ lstat: jest.fn(), readFile: jest.fn() }));

import { lstat, readFile } from 'node:fs/promises';
import { VideoService } from './video.service';
import { reelCoverOverlay } from './finish';
import { InstagramService } from '../publishing/instagram.service';

describe('Reel covers', () => {
  it('normalizes the hook and keeps both text lines inside the centered 1080×1080 crop', () => {
    const svg = reelCoverOverlay('🔥 Ўзбекистон: o‘zgacha texnologiya <test> & yangilik', '@tech_tunez').toString();
    expect(svg).toContain("O'zbekiston: o'zgacha");
    expect(svg).not.toMatch(/[^\x00-\x7f]/);
    expect(svg).not.toContain('<test>');
    expect(svg).toContain('&amp;');
    const positions = [...svg.matchAll(/<tspan x="(\d+)" y="(\d+)"/g)];
    expect(positions).toHaveLength(2);
    for (const [, x, y] of positions) {
      expect(+x).toBe(540);
      expect(+y).toBeGreaterThan(420);
      expect(+y).toBeLessThan(1500);
    }
    expect(svg).toContain('@tech_tunez');
    expect(reelCoverOverlay('Salom').toString()).not.toContain('@tech_tunez');
  });

  it('sends the uploaded cover URL on the video item and returns the published Instagram permalink', async () => {
    const service = new InstagramService({} as never, {} as never);
    const request = jest.spyOn(service as unknown as { request: () => Promise<unknown> }, 'request');
    request.mockResolvedValueOnce({
      uploadUrl: 'https://test.r2.cloudflarestorage.com/cover.jpg',
      publicUrl: 'https://media.zernio.com/cover.jpg',
    }).mockResolvedValueOnce({
      uploadUrl: 'https://test.r2.cloudflarestorage.com/reel.mp4',
      publicUrl: 'https://media.zernio.com/reel.mp4',
    }).mockResolvedValueOnce({ post: {
      _id: 'post_1', status: 'published',
      platforms: [{ platform: 'instagram', accountId: 'ig', status: 'published', platformPostUrl: 'https://instagram.com/reel/Abc123/?utm_source=share' }],
    } });
    jest.spyOn(service, 'getTarget').mockResolvedValue('ig');
    jest.mocked(lstat).mockResolvedValue({ isFile: () => true, isSymbolicLink: () => false, size: 100 } as never);
    jest.mocked(readFile).mockResolvedValue(Buffer.from('fixture'));
    const put = jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 200 }));
    const original = process.env.ENABLE_ZERNIO_PUBLISHING;
    process.env.ENABLE_ZERNIO_PUBLISHING = 'true';
    try {
      const result = await new VideoService(service).publishReel({
        filename: '11111111-1111-4111-8111-111111111111.mp4', caption: 'Caption',
      });
      expect(result).toMatchObject({ status: 'PUBLISHED', permalink: 'https://www.instagram.com/reel/Abc123/' });
      expect(put).toHaveBeenCalledTimes(2);
      expect(request).toHaveBeenNthCalledWith(1, 'media/presign', expect.objectContaining({ filename: 'cover.jpg' }));
      expect(request).toHaveBeenNthCalledWith(3, 'posts', expect.objectContaining({ mediaItems: [{
        type: 'video', url: 'https://media.zernio.com/reel.mp4', instagramThumbnail: 'https://media.zernio.com/cover.jpg',
      }] }), expect.any(String));
    } finally {
      put.mockRestore();
      if (original === undefined) delete process.env.ENABLE_ZERNIO_PUBLISHING;
      else process.env.ENABLE_ZERNIO_PUBLISHING = original;
    }
  });
});
