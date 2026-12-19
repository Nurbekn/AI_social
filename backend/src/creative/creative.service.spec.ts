import sharp from 'sharp';
import { CreativeService } from './creative.service';

describe('CreativeService', () => {
  const creative = new CreativeService();
  const longCopy = {
    title: 'O‘zbekiston jamoalari uchun sun’iy intellektdan oqilona foydalanish bo‘yicha qo‘llanma '.repeat(8),
    subtitle: 'Muhim g‘oyalarni ajratib oling va o‘zgarishlarni izchil kuzating. '.repeat(15),
    brand: 'TechTunez',
    theme: 'technology',
  } as const;

  it('renders a branded Telegram graphic', async () => {
    const bytes = await creative.render({
      title: 'AI agentlar qanday ishlaydi?',
      subtitle: ' ',
      brand: 'TechTunez',
      theme: 'technology',
      format: 'square',
    });

    expect(await sharp(bytes).metadata()).toMatchObject({
      width: 1080,
      height: 1080,
      format: 'png',
    });
  });

  it('renders a portrait Instagram graphic', async () => {
    const bytes = await creative.render({
      title: 'Sog‘lom turmush',
      subtitle: ' ',
      brand: 'Health',
      theme: 'minimal',
      format: 'portrait',
    });

    expect(await sharp(bytes).metadata()).toMatchObject({
      width: 1080,
      height: 1350,
      format: 'png',
    });
  });

  it.each([['square', 1080], ['portrait', 1350]] as const)(
    'renders long Uzbek copy as a valid %s PNG',
    async (format, height) => {
      const bytes = await creative.render({ ...longCopy, format });
      expect(await sharp(bytes).metadata()).toMatchObject({ width: 1080, height, format: 'png' });
      await expect(sharp(bytes).raw().toBuffer()).resolves.toBeInstanceOf(Buffer);
    },
  );

  it('keeps all supported slide decorations with long copy', async () => {
    const input = { ...longCopy, format: 'square' } as const;
    const plain = await creative.render(input, { index: 1, total: 5, layout: 'editorial' });
    const image = await sharp({
      create: { width: 32, height: 32, channels: 3, background: '#ff8000' },
    }).png().toBuffer();
    const slides = [
      { layout: 'chart', chart: [{ label: 'Birinchi', value: 4 }, { label: 'Ikkinchi', value: 8 }], sourceLabel: 'Manba: TechTunez' },
      { layout: 'comparison', labels: ['Afzallik', 'Cheklov'] },
      { layout: 'diagram', labels: ['Yig‘ish', 'Tahlil', 'Natija'] },
      { layout: 'image', image },
    ];
    for (const slide of slides) {
      const bytes = await creative.render(input, { index: 1, total: 5, ...slide });
      expect(bytes.equals(plain)).toBe(false);
      expect(await sharp(bytes).metadata()).toMatchObject({ width: 1080, height: 1080, format: 'png' });
    }
  });

  it('retains square carousel rendering with long copy', async () => {
    const input = { ...longCopy, format: 'square' } as const;
    const images = await creative.renderCarousel([input, { ...input, title: 'Amaliy natija' }]);
    expect(images).toHaveLength(2);
    expect(images[0].equals(images[1])).toBe(false);
  });
});
