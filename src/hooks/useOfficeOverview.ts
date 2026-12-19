import { useEffect, useState } from 'react';
import { officeApi, type OfficeOverview } from '../services/officeApi';

export function useOfficeOverview(enabled = true) {
  const [office, setOffice] = useState<OfficeOverview>();
  const [error, setError] = useState('');
  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    let controller: AbortController | undefined;
    let timer: ReturnType<typeof setTimeout>;
    function stop() {
      clearTimeout(timer);
      controller?.abort();
      controller = undefined;
    }
    async function refresh() {
      if (disposed || document.hidden || controller) return;
      const request = new AbortController();
      controller = request;
      try {
        const data = await officeApi.overview(request.signal);
        if (disposed || request.signal.aborted) return;
        setOffice(data);
        setError('');
      } catch {
        if (!disposed && !request.signal.aborted) setError('Ofis holatini yuklab bo‘lmadi.');
      } finally {
        if (controller === request) {
          controller = undefined;
          if (!disposed && !document.hidden) timer = setTimeout(refresh, 10000);
        }
      }
    }
    function visibilityChanged() {
      stop();
      if (!document.hidden) void refresh();
    }
    document.addEventListener('visibilitychange', visibilityChanged);
    void refresh();
    return () => {
      disposed = true;
      stop();
      document.removeEventListener('visibilitychange', visibilityChanged);
    };
  }, [enabled]);
  return { office, error };
}
