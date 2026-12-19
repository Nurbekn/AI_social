import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { RenderGraphicDto } from './creative.dto';

export function parseDesignSpec(
  output: string,
  brand: string,
  format: RenderGraphicDto['format'],
): RenderGraphicDto {
  if (output.length > 4000) throw new Error('Design output too large');
  const data: unknown = JSON.parse(output.trim());
  if (!data || typeof data !== 'object' || Array.isArray(data))
    throw new Error('Invalid design specification');
  const allowedKeys = ['title', 'subtitle', 'theme'];
  const keys = Object.keys(data);
  if (
    keys.length !== allowedKeys.length ||
    keys.some((key) => !allowedKeys.includes(key))
  )
    throw new Error('Unexpected design properties');
  const spec = plainToInstance(RenderGraphicDto, { ...data, brand, format });
  const errors = validateSync(spec, {
    whitelist: true,
    forbidNonWhitelisted: true,
    forbidUnknownValues: true,
  });
  if (errors.length > 0) throw new Error('Invalid design parameters');
  return spec;
}
