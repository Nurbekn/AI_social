import { useEffect, useState } from 'react';
import { Server } from 'lucide-react';
import { Card } from '../../components/ui/Card';

type WebStatus = {
  service: string;
  status: string;
  schema: string;
  uptime: number;
};

function formatUptime(seconds: number) {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const remaining = seconds % 60;

  return `${hours}h ${minutes}m ${remaining}s`;
}

export function WebStatusPanel() {
  const [status, setStatus] = useState<WebStatus>();
  const [error, setError] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    async function refresh() {
      try {
        const response = await fetch('/web-ready', {
          cache: 'no-store',
          signal: AbortSignal.any([
            controller.signal,
            AbortSignal.timeout(5000),
          ]),
        });

        if (!response.ok) {
          throw new Error('Server unavailable');
        }

        const data: WebStatus = await response.json();

        if (!controller.signal.aborted) {
          setStatus(data);
          setError(false);
        }
      } catch {
        if (!controller.signal.aborted) {
          setStatus(undefined);
          setError(true);
        }
      }
    }

    void refresh();

    const timer = window.setInterval(refresh, 10000);

    return () => {
      controller.abort();
      window.clearInterval(timer);
    };
  }, []);

  const online = !error && status?.status === 'ready';

  return (
    <Card className="system-panel">
      <div className="system-row">
        <h2>
          <Server size={20} />
          System Status
        </h2>

        <span
          className="system-health"
          data-status={
            online ? 'healthy' : error ? 'error' : 'offline'
          }
        >
          <span className="system-health-dot" />

          {online
            ? 'Online'
            : error
              ? 'Offline'
              : 'Checking...'}
        </span>
      </div>

      <div className="system-row">
        <span>Background service</span>
        <strong>
          {online ? 'Running' : 'Unavailable'}
        </strong>
      </div>

      <div className="system-row">
        <span>Server</span>
        <strong>{window.location.host}</strong>
      </div>

      <div className="system-row">
        <span>Uptime</span>
        <strong>
          {online && status
            ? formatUptime(status.uptime)
            : '—'}
        </strong>
      </div>

      <div className="system-row">
        <span>Database schema</span>
        <strong>
          {online && status?.schema
            ? 'Detected'
            : '—'}
        </strong>
      </div>

      <small>Automatically refreshes every 10 seconds.</small>
    </Card>
  );
}
