import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { RenderGraphicDto } from './creative.dto';

export function parseCarouselSpec(output: string): RenderGraphicDto[] {
  if (output.length > 8000) throw new Error('Carousel output too large');
  const data: unknown = JSON.parse(output.trim());
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new Error('Invalid carousel');
  const spec = data as Record<string, unknown>;
  if (
    Object.keys(spec).sort().join(',') !== 'brand,format,slides,theme' ||
    !Array.isArray(spec.slides) ||
    spec.slides.length < 2 ||
    spec.slides.length > 6
  ) {
    throw new Error('Invalid carousel');
  }
  return spec.slides.map((slide: unknown) => {
    if (
      !slide ||
      typeof slide !== 'object' ||
      Array.isArray(slide) ||
      Object.keys(slide).sort().join(',') !== 'subtitle,title'
    ) {
      throw new Error('Invalid carousel slide');
    }
    const dto = plainToInstance(RenderGraphicDto, {
      ...slide,
      brand: spec.brand,
      theme: spec.theme,
      format: spec.format,
    });
    if (
      validateSync(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
        forbidUnknownValues: true,
      }).length
    )
      throw new Error('Invalid carousel slide');
    return dto;
  });
}
