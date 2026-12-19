const prefix = 'ai-os-v2:unsaved:';

export function readLocalEdit<T>(key: string): { revision: number; value: T } | undefined {
  try {
    const item = JSON.parse(localStorage.getItem(prefix + key) ?? 'null');
    if (item && Number.isInteger(item.revision) && Object.hasOwn(item, 'value')) return item;
  } catch { /* Browser storage may be unavailable. */ }
}

export function writeLocalEdit<T>(key: string, revision: number, value?: T) {
  try {
    if (value === undefined) localStorage.removeItem(prefix + key);
    else localStorage.setItem(prefix + key, JSON.stringify({ revision, value }));
    return true;
  } catch { return false; }
}
