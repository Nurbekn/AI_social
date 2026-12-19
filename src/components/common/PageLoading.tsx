import { Orbit } from 'lucide-react';
import './feedback.css';
export function PageLoading() {
  return <div className="page-loading" role="status" aria-live="polite" aria-busy="true"><div className="page-loading-icon"><Orbit size={34} strokeWidth={1.5}/></div><strong>Yuklanmoqda</strong><p>Workspace tayyorlanmoqda...</p></div>;
}
