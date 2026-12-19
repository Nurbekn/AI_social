import { Suspense, useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { useLayoutStore } from '../stores/useLayoutStore';
import { Header } from './Header';
import { Sidebar } from './Sidebar';
import { ErrorBoundary } from '../components/common/ErrorBoundary';
import { PageLoading } from '../components/common/PageLoading';
import './layout.css';

export function DesktopLayout() {
  const collapsed = useLayoutStore(state => state.sidebarCollapsed);
  const toggleSidebar = useLayoutStore(state => state.toggleSidebar);
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mobile, setMobile] = useState(() => matchMedia('(max-width: 760px)').matches);
  useEffect(() => {
    const query = matchMedia('(max-width: 760px)');
    const update = () => { setMobile(query.matches); setMobileOpen(false); };
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    if (!mobileOpen) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileOpen(false);
        document.getElementById('sidebar-toggle')?.focus();
      }
    };
    document.addEventListener('keydown', close);
    return () => document.removeEventListener('keydown', close);
  }, [mobileOpen]);
  const hidden = mobile ? !mobileOpen : collapsed;

  return <div className={`desktop-layout ${collapsed ? 'is-collapsed' : ''} ${mobileOpen ? 'is-mobile-open' : ''}`}>
    {mobileOpen && <button className="sidebar-backdrop" aria-label="Menyuni yopish" onClick={() => setMobileOpen(false)} />}
    <Sidebar hidden={hidden} onNavigate={() => setMobileOpen(false)} />
    <div className="desktop-workspace">
      <Header collapsed={hidden} onToggleSidebar={mobile ? () => setMobileOpen(open => !open) : toggleSidebar} />
      <main className="desktop-content">
        <ErrorBoundary key={location.pathname}><Suspense fallback={<PageLoading />}><Outlet /></Suspense></ErrorBoundary>
      </main>
    </div>
  </div>;
}
