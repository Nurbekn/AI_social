import { Activity, Users, Layers, Building2, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useOfficeOverview } from '../../hooks/useOfficeOverview';
import { agentStatusLabel } from '../agents/agentStatus';

export function LiveDashboard() {
  const { office, error } = useOfficeOverview();

  const working = office?.agents.filter(agent =>
    ['running', 'reviewing'].includes(agent.operation)
  ).length;

  return (
    <aside className="live-dashboard">
      <header className="live-dashboard-header">
        <Activity size={20} />
        <h2>Live Dashboard</h2>
        <span className="live-dot" data-online={!!office && !error} />
      </header>

      {error && <p role="alert">{error}</p>}
      {!office && !error && <p>Yuklanmoqda...</p>}

      {office && !error && (
        <>
          <div className="live-stats">
            <div className="live-stat"><Activity size={18} /><strong>{working}</strong><span>Ishlamoqda</span></div>
            <div className="live-stat"><Users size={18} /><strong>{office.agents.length}</strong><span>Agentlar</span></div>
            <div className="live-stat"><Layers size={18} /><strong>{office.totalDrafts}</strong><span>Draftlar</span></div>
          </div>

          <section className="live-section">
            <h3>Agent Activity</h3>
            <div className="live-agents">
              {office.agents.map(agent => (
                <Link key={agent.id} to={`/agents/${agent.id}`} className="live-agent">
                  <span className="agent-status-dot" data-status={agent.operation} />
                  <div className="live-agent-info">
                    <strong>{agent.name}</strong>
                    <small>{(agent.activeRequests ?? 0) > 0 ? 'AI so‘rovi bajarilmoqda' : agent.assigned?.description ?? agentStatusLabel(agent.operation)}</small>
                  </div>
                  <ChevronRight size={16} />
                </Link>
              ))}
            </div>
          </section>

          <section className="live-section">
            <h3>System</h3>
            <div className="live-system-row"><span>Scheduler</span><strong>{office.schedulerEnabled ? 'Enabled' : 'Disabled'}</strong></div>
            <div className="live-system-row"><span>Automation</span><strong>{office.officePaused || office.emergencyStop ? 'Paused' : 'Not paused'}</strong></div>
          </section>

          <section className="live-section">
            <h3>AI Providers</h3>
            {office.providers.map(provider => (
              <div className="live-system-row" key={provider.provider}>
                <span>{provider.provider}</span><strong>{provider.status}</strong>
              </div>
            ))}
          </section>
        </>
      )}

      <Link to="/agents" className="live-office-link">
        <Building2 size={20} /><span>Virtual Office</span><ChevronRight size={18} />
      </Link>
    </aside>
  );
}
