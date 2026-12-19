const UZ_MONTHS = [
  'yan', 'fev', 'mar', 'apr', 'may', 'iyun',
  'iyul', 'avg', 'sen', 'okt', 'noy', 'dek',
] as const;

function dateParts(value: string | Date, timeZone?: string) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  const parts = new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone,
  }).formatToParts(date);
  const get = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  const monthIdx = Number(get('month')) - 1;
  return {
    day: get('day'),
    month: UZ_MONTHS[monthIdx] ?? get('month'),
    hour: get('hour'),
    minute: get('minute'),
  };
}

export function formatUzDate(value: string | Date, timeZone?: string): string {
  const p = dateParts(value, timeZone);
  return p ? `${p.day} ${p.month}` : String(value);
}

export function formatUzDateTime(value: string | Date, timeZone?: string): string {
  const p = dateParts(value, timeZone);
  return p ? `${p.day} ${p.month}, ${p.hour}:${p.minute}` : String(value);
}

export function formatUzDashDate(value: string | Date, timeZone = 'Asia/Tashkent'): string {
  const p = dateParts(value, timeZone);
  return p ? `${p.day}-${p.month}` : String(value);
}

export function formatUzDashDateTime(value: string | Date, timeZone = 'Asia/Tashkent'): string {
  const p = dateParts(value, timeZone);
  return p ? `${p.day}-${p.month}, ${p.hour}:${p.minute}` : String(value);
}

export function tashkentNow(now = new Date(), timeZone = 'Asia/Tashkent') {
  const p = dateParts(now, timeZone);
  const hour = Number(p?.hour ?? 0);
  const minute = Number(p?.minute ?? 0);
  const day = new Intl.DateTimeFormat('sv-SE', { timeZone }).format(now);
  return { day, minutes: hour * 60 + minute, clock: `${p?.hour ?? '00'}:${p?.minute ?? '00'}` };
}
