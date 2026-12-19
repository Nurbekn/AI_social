jest.mock('../database/database.service', () => ({ DatabaseService: class {} }));

import sharp from 'sharp';
import {
  ImagePolishService,
  polishPhotoBuffer,
  stripEditorialHtmlTags,
} from './image-polish.service';

async function makeSamplePhoto(width = 1600, height = 1000): Promise<Buffer> {
  return sharp({
    create: {
      width,
      height,
      channels: 3,
      background: { r: 72, g: 108, b: 148 },
    },
  })
    .jpeg({ quality: 85 })
    .toBuffer();
}

describe('ImagePolishService Pro-Edit pipeline', () => {
  it('outputs crisp 1080x1350 (4:5 default) and 1080x1080 (1:1) graded JPEGs in clean mode', async () => {
    const raw = await makeSamplePhoto(1600, 1000);

    const portrait = await polishPhotoBuffer(raw, { mode: 'clean' });
    expect(portrait.width).toBe(1080);
    expect(portrait.height).toBe(1350);
    const portraitMeta = await sharp(portrait.buffer).metadata();
    expect(portraitMeta.width).toBe(1080);
    expect(portraitMeta.height).toBe(1350);
    expect(portraitMeta.format).toBe('jpeg');

    const square = await polishPhotoBuffer(raw, { mode: 'clean', aspect: '1:1' });
    expect(square.width).toBe(1080);
    expect(square.height).toBe(1080);
    const squareMeta = await sharp(square.buffer).metadata();
    expect(squareMeta.width).toBe(1080);
    expect(squareMeta.height).toBe(1080);
  });

  it('strips all HTML tags (<b>, <i>, <code>, <tg-spoiler>) from editorial headlines and renders distinct editorial vs clean outputs', async () => {
    const rawHeadline =
      '<b>GitHub Copilot</b> <i>yangi</i> <code>Agent</code> <tg-spoiler>rejimi</tg-spoiler>';
    const stripped = stripEditorialHtmlTags(rawHeadline);
    expect(stripped).toBe('GitHub Copilot yangi Agent rejimi');
    expect(stripped).not.toMatch(/<\/?(?:b|i|code|tg-spoiler)\b/i);

    const raw = await makeSamplePhoto(1400, 1000);
    const clean = await polishPhotoBuffer(raw, { mode: 'clean' });
    const editorial = await polishPhotoBuffer(raw, {
      mode: 'editorial',
      headline: rawHeadline,
      brandHandle: '@tech_tunez',
    });

    const edMeta = await sharp(editorial.buffer).metadata();
    expect(edMeta.width).toBe(1080);
    expect(edMeta.height).toBe(1350);
    expect(Buffer.compare(clean.buffer, editorial.buffer)).not.toBe(0);

    // Bottom region of editorial card should be noticeably darker due to the smooth dark scrim.
    const cleanBottom = await sharp(clean.buffer)
      .extract({ left: 40, top: 1180, width: 1000, height: 150 })
      .stats();
    const editorialBottom = await sharp(editorial.buffer)
      .extract({ left: 40, top: 1180, width: 1000, height: 150 })
      .stats();
    expect(editorialBottom.channels[0].mean).toBeLessThan(cleanBottom.channels[0].mean);
  });

  it('switches an attached draft photo between clean and editorial modes and updates the draft revision', async () => {
    const raw = await makeSamplePhoto(1200, 900);
    const draftId = '33333333-3333-4333-8333-333333333333';
    const db = {
      contentDraft: {
        findUnique: jest.fn().mockResolvedValue({
          id: draftId,
          brand: 'TechTunez',
          topic: '<b>NVIDIA</b> yangi chip taqdimoti',
          revision: 4,
          image: new Uint8Array(raw),
          activeImage: { bytes: new Uint8Array(raw), sourceUrl: 'https://example.com/photo.jpg', provider: 'real-photo' },
        }),
        update: jest.fn().mockResolvedValue({ id: draftId }),
      },
      brandProfile: {
        findFirst: jest.fn().mockResolvedValue({
          researchPriorities: { telegramHandle: '@tech_tunez' },
        }),
      },
      draftImageAsset: {
        create: jest.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) =>
          Promise.resolve({ id: 'asset-polished', ...data }),
        ),
      },
    };

    const service = new ImagePolishService(db as never);
    const editorialAsset = await service.polishDraftPhoto(draftId, { mode: 'editorial' });
    expect(editorialAsset.mode).toBe('editorial');
    expect(editorialAsset.provider).toBe('real-photo-editorial');
    expect(editorialAsset.detail).toBe('Pro-Edit · Jurnal kartasi');
    expect(editorialAsset.width).toBe(1080);
    expect(editorialAsset.height).toBe(1350);
    const updateArg = (
      db.contentDraft.update.mock.calls[0] as [{ where: { id: string }; data: { activeImageId: string; revision: { increment: number } } }]
    )[0];
    expect(updateArg.where).toEqual({ id: draftId });
    expect(updateArg.data.activeImageId).toBe('asset-polished');
    expect(updateArg.data.revision).toEqual({ increment: 1 });

    const cleanAsset = await service.polishDraftPhoto(draftId, { mode: 'clean' });
    expect(cleanAsset.mode).toBe('clean');
    expect(cleanAsset.provider).toBe('real-photo');
    expect(cleanAsset.detail).toBe('Pro-Edit · Toza kadr');
  });
});
