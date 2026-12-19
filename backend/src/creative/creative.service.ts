import { BadRequestException, Injectable } from '@nestjs/common';
import sharp from 'sharp';
import type { RenderGraphicDto } from './creative.dto';

type SlideDecoration = {
  index: number;
  total: number;
  layout: string;
  image?: Buffer;
  labels?: string[];
  chart?: { label: string; value: number }[];
  sourceLabel?: string;
};

const THEMES = {
  technology: {
    background: '#0B1220',
    primary: '#F8FAFC',
    secondary: '#A0AEC0',
    accent: '#38BDF8',
    surface: '#142238',
  },
  minimal: {
    background: '#F4F2ED',
    primary: '#171717',
    secondary: '#525252',
    accent: '#C2410C',
    surface: '#E5E2DB',
  },
  creative: {
    background: '#17102B',
    primary: '#FAF5FF',
    secondary: '#D8B4FE',
    accent: '#A78BFA',
    surface: '#2D2048',
  },
};

const GRAPHEMES = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const FONT_STACK = 'Inter, DejaVu Sans, Liberation Sans, sans-serif';
const INSET = 104;
const CONTENT_WIDTH = 1080 - 2 * INSET;

function glyphWidth(glyph: string) {
  if (/^[ iIl1.,:;!|’'ʻ]/u.test(glyph)) return 0.37;
  if (/^[mwMW@%&]/u.test(glyph)) return 1.08;
  if (/^\p{ASCII}/u.test(glyph)) return 0.79;
  return 1.15;
}

function fitText(text: string, width: number, sizes: number[], maxLines: number) {
  const glyphs = Array.from(GRAPHEMES.segment(text.trim().replace(/\s+/gu, ' ')), ({ segment }) => segment);
  const widths = glyphs.map(glyphWidth);
  let fit = { size: sizes[0], lines: [] as string[] };
  for (const size of sizes) {
    const lines: string[] = [];
    const budget = width / size;
    let start = 0;
    while (start < glyphs.length && lines.length < maxLines) {
      let end = start;
      let lastSpace = start;
      let length = 0;
      const lastLine = lines.length === maxLines - 1;
      while (end < glyphs.length && length + widths[end] <= budget) {
        if (glyphs[end] === ' ') lastSpace = end;
        length += widths[end++];
      }
      if (end < glyphs.length && lastLine) {
        while (end > start && length + glyphWidth('…') > budget) length -= widths[--end];
        lines.push(glyphs.slice(start, end).join('').trimEnd() + '…');
        break;
      }
      if (end < glyphs.length && lastSpace > start) end = lastSpace;
      end = Math.max(start + 1, end);
      lines.push(glyphs.slice(start, end).join('').trimEnd());
      start = glyphs[end] === ' ' ? end + 1 : end;
    }
    fit = { size, lines };
    if (start >= glyphs.length) break;
  }
  return fit;
}

@Injectable()
export class CreativeService {
  async renderCarousel(slides: RenderGraphicDto[]): Promise<Buffer[]> {
    if (!Array.isArray(slides) || slides.length < 2 || slides.length > 6) {
      throw new BadRequestException('Carousel requires 2–6 slides');
    }
    const first = slides[0];
    if (
      slides.some(
        (slide) =>
          slide.brand !== first.brand ||
          slide.theme !== first.theme ||
          slide.format !== first.format,
      )
    ) {
      throw new BadRequestException('Inconsistent carousel branding');
    }
    const images: Buffer[] = [];
    for (const slide of slides) images.push(await this.render(slide));
    return images;
  }

  private escape(text: string): string {
    return (
      text
        // Strip XML-forbidden control characters before escaping markup.
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;')
    );
  }

  async render(dto: RenderGraphicDto, slide?: SlideDecoration): Promise<Buffer> {
    const width = 1080;
    const height = dto.format === 'portrait' ? 1350 : 1080;
    const theme = THEMES[dto.theme];
    if (slide?.image && slide.layout !== 'image') {
      throw new BadRequestException('Use the image layout for a slide with an image');
    }
    const chart = slide?.layout === 'chart' ? (slide.chart ?? []) : [];
    const labels = slide?.layout === 'comparison' || slide?.layout === 'diagram'
      ? (slide.labels ?? [])
      : [];
    const footer = height - 144;
    const decorationHeight = slide?.image ? 230 : chart.length ? chart.length * 38 + 36 : labels.length ? 104 : 0;
    const decorationTop = footer - decorationHeight - 24;
    const textTop = height === 1350 ? 280 : 226;
    const textBottom = decorationTop - 32;
    const title = fitText(dto.title, CONTENT_WIDTH, [68, 60, 52, 46], decorationHeight ? 3 : 4);
    const textSvg = (fit: typeof title, top: number, lineHeight: number, color: string, weight = 400) =>
      fit.lines.map((line, index) =>
        `<text x="${INSET}" y="${top + fit.size + index * lineHeight}" font-size="${fit.size}" font-weight="${weight}" fill="${color}">${this.escape(line)}</text>`,
      ).join('');
    const titleSpacing = Math.round(title.size * 1.15);
    const subtitleTop = textTop + title.lines.length * titleSpacing + 24;
    const subtitleSpacing = 39;
    const subtitleLines = Math.max(1, Math.min(5, Math.floor((textBottom - subtitleTop) / subtitleSpacing)));
    const subtitle = fitText(dto.subtitle, CONTENT_WIDTH, [31, 28, 25], subtitleLines);

    const labelVisual = labels.map((label, index) => {
      const cell = CONTENT_WIDTH / labels.length;
      const x = INSET + cell * index;
      const [fitted] = fitText(label, cell - 36, [22, 19], 1).lines;
      return `<rect x="${x + 3}" y="${decorationTop}" width="${cell - 6}" height="104" rx="18" fill="${theme.surface}" stroke="${theme.accent}" stroke-opacity=".3"/>
        <text text-anchor="middle" x="${x + cell / 2}" y="${decorationTop + 61}" fill="${theme.primary}" font-size="19">${this.escape(fitted ?? '')}</text>`;
    }).join('');
    const maximum = Math.max(1, ...chart.map(({ value }) => value));
    const chartVisual = chart.map(({ label, value }, index) => {
      const y = decorationTop + index * 38;
      const bar = Math.round(value / maximum * 452);
      const [fitted] = fitText(label, 240, [18], 1).lines;
      return `<text x="${INSET}" y="${y + 20}" font-size="18" fill="${theme.primary}">${this.escape(fitted ?? '')}</text>
        <rect x="360" y="${y + 3}" width="452" height="20" rx="10" fill="${theme.surface}"/>
        <rect x="360" y="${y + 3}" width="${bar}" height="20" rx="10" fill="${theme.accent}"/>
        <text x="976" y="${y + 20}" text-anchor="end" font-size="18" fill="${theme.primary}">${value}</text>`;
    }).join('');
    const [source] = fitText(slide?.sourceLabel ?? '', CONTENT_WIDTH, [17], 1).lines;
    const [brand] = fitText(dto.brand.toUpperCase(), CONTENT_WIDTH - 182, [23], 1).lines;
    const [footerBrand] = fitText(dto.brand, CONTENT_WIDTH - 96, [21], 1).lines;
    const badgeWidth = Math.max(112, 62 + Array.from(brand ?? '').reduce((width, glyph) => width + glyphWidth(glyph) * 23, 0));
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
      <defs>
        <linearGradient id="canvas" x2="100%" y2="100%"><stop stop-color="${theme.background}"/><stop offset="1" stop-color="${theme.surface}"/></linearGradient>
        <radialGradient id="glow"><stop stop-color="${theme.accent}" stop-opacity=".37"/><stop offset="1" stop-color="${theme.accent}" stop-opacity="0"/></radialGradient>
        <linearGradient id="glass" x2="0" y2="100%"><stop stop-color="${theme.primary}" stop-opacity=".08"/><stop offset="1" stop-color="${theme.background}" stop-opacity=".54"/></linearGradient>
        <pattern id="grid" width="56" height="56" patternUnits="userSpaceOnUse"><path d="M 56 0 H 0 V 56" fill="none" stroke="${theme.primary}" stroke-opacity=".055"/></pattern>
      </defs>
      <rect width="${width}" height="${height}" fill="url(#canvas)"/>
      <ellipse cx="915" cy="230" rx="600" ry="520" fill="url(#glow)"/>
      <rect width="${width}" height="${height}" fill="url(#grid)"/>
      <rect x="52" y="52" width="976" height="${height - 104}" rx="42" fill="url(#glass)" stroke="${theme.primary}" stroke-opacity=".17" stroke-width="2"/>
      <g font-family="${FONT_STACK}">
        <rect x="${INSET}" y="106" width="${Math.min(CONTENT_WIDTH - 104, badgeWidth)}" height="56" rx="28" fill="${theme.surface}" stroke="${theme.accent}" stroke-opacity=".38"/>
        <circle cx="130" cy="134" r="6" fill="${theme.accent}"/>
        <text x="149" y="142" font-size="23" font-weight="700" fill="${theme.primary}">${this.escape(brand ?? '')}</text>
        ${slide ? `<rect x="890" y="106" width="86" height="56" rx="28" fill="${theme.surface}" stroke="${theme.accent}" stroke-opacity=".38"/>
        <text x="933" y="142" text-anchor="middle" font-size="22" font-weight="700" fill="${theme.primary}">${slide.index}/${slide.total}</text>` : ''}
        ${textSvg(title, textTop, titleSpacing, theme.primary, 700)}
        ${textSvg(subtitle, subtitleTop, subtitleSpacing, theme.secondary)}
        ${labelVisual}${chartVisual}
        ${chart.length && source ? `<text x="${INSET}" y="${decorationTop + chart.length * 38 + 20}" font-size="17" fill="${theme.secondary}">${this.escape(source)}</text>` : ''}
        <line x1="${INSET}" y1="${footer}" x2="976" y2="${footer}" stroke="${theme.accent}" stroke-opacity=".65"/>
        <text x="${INSET}" y="${footer + 49}" font-size="21" font-weight="600" fill="${theme.secondary}">${this.escape(footerBrand ?? '')}</text>
        <path d="M 976 ${footer + 40} l -12 -12 l -12 12 l 12 12 Z" fill="none" stroke="${theme.accent}" stroke-width="3"/>
      </g>
    </svg>`;
    const graphic = sharp(Buffer.from(svg));
    if (slide?.image) {
      const image = await sharp(slide.image)
        .resize(CONTENT_WIDTH, decorationHeight, { fit: 'cover' })
        .composite([{
          input: Buffer.from(`<svg width="${CONTENT_WIDTH}" height="${decorationHeight}"><rect width="100%" height="100%" rx="20" fill="#fff"/></svg>`),
          blend: 'dest-in',
        }])
        .png()
        .toBuffer();
      graphic.composite([{ input: image, left: INSET, top: decorationTop }]);
    }
    return graphic.png({ compressionLevel: 6 }).toBuffer();
  }
}
