import { SelectMenu } from '../../components/ui/SelectMenu';
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Plus, Search, Building2, Users, MessagesSquare, Settings2 } from 'lucide-react';

import { Card } from '../../components/ui/Card';
import { AgentCard } from './AgentCard';
import { departments } from './agentsCatalog';
import { importLegacyAgents, legacyImportAvailable, useAgentStore } from './useAgentStore';
import { backendAgentDefinition } from './useAgentDefinition';
import { OfficeSettingsPanel } from './OfficeSettingsPanel';
import { useOfficeOverview } from '../../hooks/useOfficeOverview';
import { VirtualOffice } from './VirtualOffice';
import { MeetingRoom } from './MeetingRoom';
import { isTestGhostAgent } from './agentStatus';
import { useOwnerSession } from '../../services/apiClient';

import './agents.css';

export function AgentsPage() {
  const [query, setQuery] = useState('');
  const [department, setDepartment] = useState('all');
  const [params, setParams] = useSearchParams();
  const currentTab = params.get('tab');
  const tab = currentTab === 'employees' || currentTab === 'meetings' || currentTab === 'settings' ? currentTab : 'office';
  const setTab = (value: string) => setParams(value === 'office' ? {} : { tab: value });
  const tabs = [
    { id: 'office', label: 'Virtual ofis', icon: Building2 },
    { id: 'employees', label: 'Xodimlar', icon: Users },
    { id: 'meetings', label: 'Majlislar', icon: MessagesSquare },
    { id: 'settings', label: 'Sozlamalar', icon: Settings2 },
  ] as const;
  const normalizedQuery = query.trim().toLowerCase();
  const { agents, loading, error, refresh } = useAgentStore();
  const authorized = useOwnerSession();
  const { office, error: officeError } = useOfficeOverview(authorized);
  const [meetingIds, setMeetingIds] = useState<string[]>([]);
  const [importing, setImporting] = useState(false);
  const [importMessage, setImportMessage] = useState('');
  const allAgents = agents
    .filter(record => !isTestGhostAgent(record.name))
    .map(record => ({ ...backendAgentDefinition(record), backendId: record.id, status: record.status }));
  const liveOfficeAgents = (office?.agents ?? []).filter(agent => !isTestGhostAgent(agent.name));

  async function importAgents() {
    if (importing || !window.confirm('Brauzerdagi prompt va model sozlamalari faol bo‘ladi. Serverdagi promptlar tarixda saqlanadi. Davom etasizmi?')) return;
    setImporting(true);
    try {
      await importLegacyAgents();
      setImportMessage('Agent sozlamalari import qilindi.');
    } catch {
      setImportMessage('Import tugallanmadi. Brauzerdagi nusxa saqlandi. Qayta urinishingiz mumkin.');
    } finally {
      refresh();
      setImporting(false);
    }
  }

  const filteredAgents = allAgents.filter(agent => {
    const matchesDepartment = department === 'all' || agent.department === department;
    const searchableText = [agent.name, agent.description, ...agent.capabilities].join(' ').toLowerCase();
    return matchesDepartment && searchableText.includes(normalizedQuery);
  });

  return <section className="agents-page">
    <header className="agents-page-header agents-page-heading">
      <div><h1>AI jamoa</h1></div>
      <Link to="/agents/new" className="ui-button ui-button--primary"><Plus size={18} />Yangi agent</Link>
    </header>

    <nav className="team-tabs" aria-label="AI jamoa bo‘limlari">
      {tabs.map(item => {
        const Icon = item.icon;
        return <button type="button" key={item.id} aria-pressed={tab === item.id} data-active={tab === item.id} onClick={() => setTab(item.id)}>
          <Icon size={18} />{item.label}
        </button>;
      })}
    </nav>

    {officeError && <p role="alert">{officeError}</p>}
    {!office && !officeError && authorized && <p role="status">Jamoa holati yuklanmoqda...</p>}

    {office && <>
      <div className="team-panel" hidden={tab !== 'office'}>
        {!officeError && <VirtualOffice agents={liveOfficeAgents} meetingIds={meetingIds} onOpenMeeting={() => setTab('meetings')} />}
      </div>
      <div id="office-meeting" className="team-panel" hidden={tab !== 'meetings'}>
        <MeetingRoom agents={liveOfficeAgents} onMeetingChange={setMeetingIds} />
      </div>
    </>}

    <div className="team-panel" hidden={tab !== 'employees'}>
      <div className="agents-toolbar">
        <div className="agents-search"><Search size={18} /><input value={query} aria-label="Agentlarni qidirish" placeholder="Agentlarni qidirish..." onChange={event => setQuery(event.target.value)} /></div>
        <SelectMenu label="Agent bo‘limi" value={department} options={[
          { value: 'all', label: 'Barcha bo‘limlar' },
          ...Object.entries(departments).map(([value, label]) => ({ value, label })),
        ]} onChange={setDepartment} />
      </div>
      {!loading && !error && <p className="agents-result-count">{filteredAgents.length} ta xodim</p>}
      {loading ? <p role="status">Agentlar yuklanmoqda...</p> : error ? <p role="alert">{error}</p> : filteredAgents.length ? (
        <div className="agents-grid">
          {filteredAgents.map(agent => <AgentCard key={agent.id} agent={agent} status={agent.status} activity={office?.agents.find(item => item.id === agent.backendId)} />)}
        </div>
      ) : <Card className="agents-empty"><Search size={32} /><h3>Agent topilmadi</h3><p>Qidiruv yoki filtrni o‘zgartiring.</p></Card>}
    </div>

    {tab === 'settings' && authorized && <div className="team-panel">
      <OfficeSettingsPanel />
      {legacyImportAvailable() && <details className="office-advanced">
        <summary>Eski sozlamalarni import qilish</summary>
        <button className="ui-button ui-button--secondary" disabled={importing} onClick={importAgents}>Import qilish</button>
      </details>}
      {importMessage && <p role="status">{importMessage}</p>}
      <Link to="/settings?section=providers">AI modellarini boshqarish</Link>
    </div>}
  </section>;
}
