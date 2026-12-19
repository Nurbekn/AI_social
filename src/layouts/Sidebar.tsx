import { NavLink, useLocation, useNavigate } from 'react-router-dom';
import { Orbit, SquarePen, ChevronRight } from 'lucide-react';
import { appConfig } from '../app/config';
import { useActiveBrand } from '../hooks/useActiveBrand';
import { AtlasConversationSidebar } from '../features/atlas/AtlasConversationSidebar';
import { useAtlasDraftStore } from '../features/atlas/useAtlasDraftStore';
import { navigation } from './navigation';

export function Sidebar({ hidden, onNavigate }: { hidden: boolean; onNavigate: () => void }) {
  const navigate = useNavigate();
  const location = useLocation();
  const { brandName } = useActiveBrand();
  const isChannelPage = ['/channels', '/telegram', '/instagram'].includes(location.pathname);
  const newConversation = useAtlasDraftStore(state => state.newConversation);
  function handleNewConversation() { newConversation(); navigate('/'); onNavigate(); }

  return <aside className="sidebar" id="main-sidebar" inert={hidden}>
    <div className="sidebar-brand"><div className="brand-icon"><Orbit size={25} strokeWidth={1.8} /></div><div className="brand-info"><strong>{appConfig.name}</strong><span>{brandName}</span></div></div>
    <div className="sidebar-actions">
      <button type="button" className="sidebar-new-chat" onClick={handleNewConversation}><SquarePen size={17} /><span>Yangi suhbat</span></button>
    </div>
    <div className="sidebar-scroll">
      <nav aria-label="Asosiy navigatsiya">{navigation.map(group => <div className="navigation-group" key={group.label}><span className="navigation-label">{group.label}</span>{group.items.map(item => {
        const Icon = item.icon;
        return <NavLink key={item.path} to={item.path} title={item.description} end={item.path === '/'} onClick={onNavigate} className={({ isActive }) => `navigation-item ${isActive || (item.path === '/channels' && isChannelPage) ? 'is-active' : ''}`}>
          <span className="navigation-icon" data-path={item.path}><Icon size={19} strokeWidth={2} /></span>
          <span>{item.label}</span>
        </NavLink>;
      })}</div>)}</nav>
      {location.pathname === '/' && <AtlasConversationSidebar onNavigate={onNavigate} />}
    </div>
    <NavLink to="/settings" onClick={onNavigate} className="sidebar-footer" title="Workspace sozlamalari"><div className="sidebar-profile-avatar">{appConfig.workspace.ownerName.charAt(0)}</div><div className="sidebar-profile-info"><strong>{appConfig.workspace.ownerName}</strong><span>Egasi</span></div><ChevronRight className="sidebar-profile-arrow" size={15} /></NavLink>
  </aside>;
}
