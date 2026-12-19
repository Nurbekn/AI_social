import sharp from 'sharp';
import { imageDimensions, normalizeImage } from './image-normalization';

it('normalizes portrait assets and applies escaped watermark text', async () => {
  const size = imageDimensions('instagram', 'text');
  const input = await sharp({
    create: { width: 32, height: 16, channels: 3, background: '#285c81' },
  })
    .jpeg()
    .toBuffer();
  const plain = await normalizeImage(input, size);
  const marked = await normalizeImage(input, size, {
    text: 'A < B & C',
    position: 'top-left',
  });
  expect(await sharp(marked).metadata()).toMatchObject({
    width: 1080,
    height: 1350,
    format: 'png',
  });
  expect(marked.equals(plain)).toBe(false);
});

it('rejects SVG input and selects square output for Telegram', async () => {
  const size = imageDimensions('telegram', 'portrait');
  expect(size).toEqual({ width: 1080, height: 1080 });
  const vector = Buffer.from(
    '<svg xmlns="http://www.w3.org/2000/svg" width="30" height="30"></svg>',
  );
  await expect(normalizeImage(vector, size)).rejects.toThrow(
    'static PNG, JPEG or WebP',
  );
});
