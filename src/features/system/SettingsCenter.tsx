import { Link, Navigate, useSearchParams } from 'react-router-dom';
import { UserRound, BrainCircuit, Workflow, ShieldCheck, ChevronRight, Globe, Sparkles } from 'lucide-react';
import { appConfig } from '../../app/config';
import { useActiveBrand } from '../../hooks/useActiveBrand';
import { AiConfiguration } from '../providers/AiConfiguration';
import { WebStatusPanel } from './WebStatusPanel';
import { EmergencyStop } from './EmergencyStop';
import { AutomationSettings } from './AutomationSettings';
import { ResearchSourceSettingsPanel } from './ResearchSourceSettingsPanel';
import { RecurringPostSettings } from './RecurringPostSettings';
import './settings.css';
import './system.css';

const sections = [
  { id: 'general', name: 'Umumiy', description: 'Workspace va profil', icon: UserRound, color: '#38bdf8' },
  { id: 'brand', name: 'Brend profili', description: 'Brend ma’lumotlari va ovoz uslubi', icon: Sparkles, color: '#f472b6' },
  { id: 'providers', name: 'AI provayderlari', description: 'AI akkauntlar va modellar', icon: BrainCircuit, color: '#a78bfa' },
  { id: 'automation', name: 'Avtomatlashtirish', description: 'Avtomatik ishlash', icon: Workflow, color: '#fb923c' },
  { id: 'research', name: 'Manbalar', description: 'Raqobatchilar va mahalliy yangiliklar', icon: Globe, color: '#2dd4bf' },
  { id: 'system', name: 'Tizim', description: 'Holat va xavfsizlik', icon: ShieldCheck, color: '#4ade80' },
] as const;

const legacyRoutes: Record<string, string> = {
  'bot-builder': '/telegram?tab=bot',
  community: '/telegram?tab=community',
  'instagram-community': '/instagram?tab=community',
  'instagram-inbox': '/instagram?tab=inbox',
  agents: '/agents',
  channels: '/channels',
  integrations: '/channels',
};

function GeneralSettings() {
  const { brandName } = useActiveBrand();
  const ownerLabel = appConfig.workspace.ownerName;
  return <section className="settings-card">
    <div className="settings-profile">
      <div className="settings-avatar">{brandName.charAt(0).toUpperCase()}</div>
      <div><strong>{ownerLabel}</strong><p>Egasi</p></div>
    </div>
    <div className="settings-detail"><span>Workspace</span><strong>{brandName}</strong></div>
    <div className="settings-detail"><span>AI boshqaruvchi</span><strong>{appConfig.assistantName}</strong></div>
  </section>;
}

function BrandProfileShortcut() {
  const { brand, brandName } = useActiveBrand();
  return <section className="settings-card">
    <div className="settings-detail"><span>Faol brend</span><strong>{brand?.name ?? brandName}</strong></div>
    {brand?.language && <div className="settings-detail"><span>Asosiy til</span><strong>{brand.language.toUpperCase()}</strong></div>}
    <div className="studio-actions" style={{ marginTop: 12 }}>
      <Link className="ui-button ui-button--primary" to="/intelligence">
        Brend profilini tahrirlash
      </Link>
    </div>
  </section>;
}

export function SettingsCenter() {
  const [params, setParams] = useSearchParams();
  const requested = params.get('section') ?? 'general';
  if (Object.hasOwn(legacyRoutes, requested)) return <Navigate to={legacyRoutes[requested]} replace />;
  const current = sections.find(item => item.id === requested) ?? sections[0];
  return <section className="settings-center">
    <header className="settings-heading"><h1>Sozlamalar</h1></header>
    <div className="settings-layout">
      <nav className="settings-navigation" aria-label="Sozlamalar bo‘limlari">
        {sections.map(item => { const Icon = item.icon; return <button type="button" key={item.id} data-selected={current.id === item.id} aria-current={current.id === item.id ? 'page' : undefined} onClick={() => setParams({ section: item.id })}>
          <span className="settings-nav-icon" style={{ color: item.color, backgroundColor: `${item.color}18` }}><Icon size={20} /></span>
          <span className="settings-nav-label">{item.name}<small>{item.description}</small></span><ChevronRight size={14} />
        </button>; })}
      </nav>
      <div className="settings-content">
        <header className="settings-section-header"><h2>{current.name}</h2><p>{current.description}</p></header>
        {current.id === 'general' && <GeneralSettings />}
        {current.id === 'brand' && <BrandProfileShortcut />}
        {current.id === 'providers' && <AiConfiguration />}
        {current.id === 'automation' && <><AutomationSettings /><RecurringPostSettings /></>}
        {current.id === 'research' && <ResearchSourceSettingsPanel />}
        {current.id === 'system' && <><WebStatusPanel /><EmergencyStop /></>}
      </div>
    </div>
  </section>;
}
