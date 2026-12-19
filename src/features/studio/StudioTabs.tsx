import { FileText, CalendarDays, Send, Images, Clapperboard, Lightbulb } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';

const tabs = [
  { path: '/studio', label: 'Draftlar', icon: FileText },
  { path: '/studio?view=scheduled', label: 'Rejada', icon: CalendarDays },
  { path: '/studio?view=published', label: 'Joylangan', icon: Send },
  { path: '/studio?view=carousel', label: 'Carousel', icon: Images },
  { path: '/studio/video', label: 'Video', icon: Clapperboard },
  { path: '/studio/content-bank', label: 'G‘oyalar', icon: Lightbulb },
];

export function StudioTabs() {
  const location = useLocation();
  const view = new URLSearchParams(location.search).get('view');
  const activePath = location.pathname === '/studio'
    ? ['published', 'carousel', 'scheduled'].includes(view ?? '')
      ? `/studio?view=${view}`
      : '/studio'
    : location.pathname;

  return <nav className="studio-tabs" aria-label="Kontent bo‘limlari">
    {tabs.map(tab => {
      const Icon = tab.icon;
      const active = activePath === tab.path;
      return <Link key={tab.path} to={tab.path} className={active ? 'is-active' : ''} aria-current={active ? 'page' : undefined}>
        <Icon size={17} />{tab.label}
      </Link>;
    })}
  </nav>;
}
