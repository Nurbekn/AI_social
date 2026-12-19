import { useEffect, useState } from 'react';
import { useOwnerSession } from '../services/apiClient';
import { officeApi } from '../services/officeApi';

export interface ActiveBrandInfo {
  id: string;
  name: string;
  language?: string;
}

const BRAND_UPDATED_EVENT = 'aios:brand-updated';
const TEST_BRAND_RE = /^(Creative Verification|Test |Approval Test)/i;
let cachedBrand: ActiveBrandInfo | null = null;

export function isTestBrandName(name: string): boolean {
  return TEST_BRAND_RE.test(name.trim());
}

export function pickPrimaryBrand<T extends { id: string; name: string; language?: string; office?: unknown | null }>(
  items: T[],
): T | null {
  if (!items.length) return null;
  const real = items.filter((item) => !isTestBrandName(item.name));
  const pool = real.length ? real : items;
  return pool.find((item) => Boolean(item.office)) ?? pool[0] ?? null;
}

export function notifyActiveBrandUpdated(brand?: ActiveBrandInfo | null) {
  if (brand !== undefined) cachedBrand = brand;
  else cachedBrand = null;
  window.dispatchEvent(new Event(BRAND_UPDATED_EVENT));
}

export function useActiveBrand() {
  const authorized = useOwnerSession();
  const [brand, setBrand] = useState<ActiveBrandInfo | null>(() => cachedBrand);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const onUpdated = () => {
      setBrand(cachedBrand);
      setTick((v) => v + 1);
    };
    window.addEventListener(BRAND_UPDATED_EVENT, onUpdated);
    return () => window.removeEventListener(BRAND_UPDATED_EVENT, onUpdated);
  }, []);

  useEffect(() => {
    if (!authorized) return;
    let active = true;
    officeApi
      .brands()
      .then((items) => {
        if (!active) return;
        const primary = pickPrimaryBrand(items);
        const chosen = primary ? { id: primary.id, name: primary.name, language: primary.language } : null;
        cachedBrand = chosen;
        setBrand(chosen);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [authorized, tick]);

  const brandName = brand?.name?.trim() || 'AI OS';

  useEffect(() => {
    document.title = brandName === 'AI OS' ? 'AI OS' : `${brandName} — AI OS`;
  }, [brandName]);

  return {
    brand,
    brandId: brand?.id ?? null,
    brandName,
    refreshBrand: () => notifyActiveBrandUpdated(),
  };
}
