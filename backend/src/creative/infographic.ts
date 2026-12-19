import sharp from 'sharp';

interface DataPoint {
  label: string;
  value: number;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

export async function renderInfographic(data: DataPoint[]): Promise<Buffer> {
  if (
    !Array.isArray(data) ||
    data.length < 2 ||
    data.length > 5 ||
    data.some(
      (item) =>
        typeof item.label !== 'string' ||
        !/^[\p{L}\p{N} .’'-]{1,25}$/u.test(item.label) ||
        !Number.isFinite(item.value) ||
        item.value < 0 ||
        item.value > 1e12,
    )
  ) {
    throw new Error('Invalid infographic data');
  }
  const max = Math.max(...data.map((item) => item.value), 1);
  const bars = data
    .map((item, index) => {
      const y = 180 + index * 155;
      const width = (item.value / max) * 900;
      return `<text x="90" y="${y}" font-size="32" fill="#F8FAFC">${escapeXml(item.label)}</text>
      <text x="990" y="${y}" text-anchor="end" font-size="32" fill="#38BDF8">${item.value}</text>
      <rect x="90" y="${y + 25}" width="900" height="38" rx="8" fill="#142238"/>
      <rect x="90" y="${y + 25}" width="${width}" height="38" rx="8" fill="#38BDF8"/>`;
    })
    .join('');
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1080">
    <rect width="1080" height="1080" fill="#0B1220"/>
    <g font-family="DejaVu Sans"><text x="90" y="100" font-size="48" font-weight="bold" fill="#F8FAFC">Comparison</text>${bars}</g></svg>`;
  return sharp(Buffer.from(svg)).png().toBuffer();
}
