import { BadRequestException } from '@nestjs/common';
import sharp from 'sharp';

export const imageByteLimit = 8 * 1024 * 1024;
export type WatermarkPosition =
  'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export function imageDimensions(platform: string | null, format: string) {
  const portrait =
    platform === 'instagram' ||
    (platform !== 'telegram' && format === 'portrait');
  return { width: 1080, height: portrait ? 1350 : 1080 };
}

export async function normalizeImage(
  bytes: Buffer,
  size: ReturnType<typeof imageDimensions>,
  watermark?: { text: string; position: WatermarkPosition },
) {
  if (!bytes.length || bytes.length > imageByteLimit)
    throw new BadRequestException('Image exceeds the input size limit');
  const image = sharp(bytes, { limitInputPixels: 24_000_000, failOn: 'error' });
  const info = await image.metadata().catch(() => null);
  if (
    !info ||
    !['jpeg', 'png', 'webp'].includes(info.format) ||
    (info.pages ?? 1) !== 1
  )
    throw new BadRequestException('Use a static PNG, JPEG or WebP image');
  const resized = image
    .rotate()
    .resize(size.width, size.height, { fit: 'cover' });
  if (watermark) {
    const text = watermark.text.replace(
      /[&<>"']/g,
      (char) =>
        ({
          '&': '&amp;',
          '<': '&lt;',
          '>': '&gt;',
          '"': '&quot;',
          "'": '&apos;',
        })[char] ?? '',
    );
    const right = watermark.position.endsWith('right');
    const x = right ? size.width - 42 : 42;
    const y = watermark.position.startsWith('top') ? 58 : size.height - 38;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${size.width}" height="${size.height}">
      <text x="${x}" y="${y}" text-anchor="${right ? 'end' : 'start'}" font-family="DejaVu Sans" font-size="28" font-weight="bold" fill="white" stroke="#161616" stroke-width="4" paint-order="stroke">${text}</text>
    </svg>`;
    resized.composite([{ input: Buffer.from(svg) }]);
  }
  const png = await resized.png({ compressionLevel: 8 }).toBuffer();
  if (png.length > imageByteLimit)
    throw new BadRequestException(
      'Prepared image exceeds the output size limit',
    );
  return png;
}
