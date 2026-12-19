/* eslint react-hooks/set-state-in-effect: off -- These effects synchronize request lifecycle state and server data. */
import { useEffect, useState, type ReactNode } from 'react';
import { setupApi, type SetupStatus } from '../../services/setupApi';
import { PageLoading } from '../../components/common/PageLoading';
import { SetupWizard } from './SetupWizard';

export function WorkspaceEntry({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<SetupStatus>();
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setError('');
    setStatus(undefined);
    setupApi.status().then((data) => {
      if (active) setStatus(data);
    }).catch(() => {
      if (active) setError('Workspace holatini yuklab bo‘lmadi.');
    });
    return () => { active = false; };
  }, [revision]);

  if (error) return <section className="page-error"><h2>AI OS bilan aloqa o‘rnatilmadi</h2><p>{error}</p><button onClick={() => setRevision((value) => value + 1)}>Qayta urinish</button></section>;
  if (!status) return <PageLoading />;
  if (!status.completed) return <SetupWizard status={status} onStarted={() => setRevision((value) => value + 1)} />;
  return <>{children}</>;
}
