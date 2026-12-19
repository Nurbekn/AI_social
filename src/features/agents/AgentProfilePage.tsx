import { AgentModelsPanel } from '../providers/AgentModelsPanel';
import '../system/settings.css';
import { useState } from 'react';
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, ListChecks, MessageSquare, ShieldCheck, Zap } from "lucide-react";

import { useOfficeOverview } from '../../hooks/useOfficeOverview';
import { apiRequest } from '../../services/apiClient';
import { taskMessage, taskStatus } from '../../components/common/taskFeedback';
import { Card } from "../../components/ui/Card";
import { departments } from "./agentsCatalog";
import { AgentPromptEditor } from "./AgentPromptEditor";
import { useAgentDefinition } from "./useAgentDefinition";

import "./agents.css";

export function AgentProfilePage() {
  const { agentId } = useParams();
  const { agent, record, loading, error } = useAgentDefinition(agentId);

  if (!agent || !record) {
    return (
      <section className="agents-page">
        <h1>{loading ? "Agent yuklanmoqda..." : error ?? "Agent topilmadi"}</h1>
        <Link to="/agents">Virtual ofisga qaytish</Link>
      </section>
    );
  }

  const Icon = agent.icon;

  return (
    <section className="agents-page agent-profile">
      <Link to="/agents" className="agent-back-link">
        <ArrowLeft size={18} />
        Virtual ofis
      </Link>

      <Card className="agent-profile-header">
        <div className="agent-profile-icon" style={{ color: agent.color }}><Icon size={36} /></div>
        <div className="agent-profile-info">
          <span>{departments[agent.department]}</span>
          <h1>{agent.name}</h1>
          <p>{agent.description}</p>
        </div>
        <Link
          to={record.catalogKey === "atlas" ? "/" : `/agents/${record.id}/chat`}
          className="ui-button ui-button--primary"
        >
          <MessageSquare size={17} />
          Suhbat
        </Link>
      </Card>

      <div className="agent-profile-grid">
        <Card className="agent-detail-card">
          <h2><ListChecks size={19} /> Vazifalari</h2>
          <ul>{agent.responsibilities.map((item) => <li key={item}>{item}</li>)}</ul>
        </Card>
        <Card className="agent-detail-card">
          <h2><Zap size={19} /> Ko‘nikmalari</h2>
          <div className="agent-skills">{agent.capabilities.map((item) => <span key={item}>{item}</span>)}</div>
        </Card>
        <Card className="agent-detail-card">
          <h2><ShieldCheck size={19} /> Ruxsat chegaralari</h2>
          <ul>{agent.restrictions.map((item) => <li key={item}>{item}</li>)}</ul>
        </Card>
      </div>
      <AgentActivity agentId={record.id} />
      <AgentModelsPanel key={`model-${record.id}`} agentId={record.id} />
      <AgentPromptEditor key={record.id} agent={record} />
    </section>
  );
}

function AgentActivity({ agentId }: { agentId: string }) {
  const { office, error } = useOfficeOverview();
  const activity = office?.agents.find(agent => agent.id === agentId);
  return <section className="agent-activity">
    <h2>Vazifalar va natijalar</h2>
    {error ? <p role="alert">{error}</p> : !office ? <p role="status">Faoliyat yuklanmoqda…</p> :
      <p>{(activity?.activeRequests ?? 0) > 0 ? 'Agent hozir AI so‘rovini bajaryapti.' : 'Hozir faol AI so‘rovi yo‘q.'}</p>}
    {!!activity?.open.length && <ul>{activity.open.map(task => <li key={task.id}>
      <strong>{task.description}</strong><small>{taskStatus(task.status)}</small>
      {task.detail && <p>{taskMessage(task.detail)}</p>}
    </li>)}</ul>}
    {activity?.recentRuns?.length ? activity.recentRuns.map(run => <RunResult key={run.id} run={run} />) :
      office && <p>Yaqinda bajarilgan ishlar yo‘q.</p>}
  </section>;
}

function RunResult({ run }: { run: import('../../services/officeApi').OfficeRun }) {
  const [data, setData] = useState<{ output?: string | null; error?: string | null }>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);

  async function load() {
    if (data || loading) return;
    setLoading(true);
    setError(false);
    try { setData(await apiRequest(`/api/agent-runtime/runs/${encodeURIComponent(run.id)}`)); }
    catch { setError(true); }
    finally { setLoading(false); }
  }

  return <details onToggle={event => { if (event.currentTarget.open) void load(); }}>
    <summary>{taskStatus(run.status)} · {run.task}</summary>
    {run.model && <p>{run.provider} · {run.model}</p>}
    <time dateTime={run.createdAt}>{new Date(run.createdAt).toLocaleString('uz-UZ')}</time>
    {loading && <p role="status">Natija yuklanmoqda…</p>}
    {error && <p role="alert">Natijani yuklab bo‘lmadi. <button onClick={() => void load()}>Qayta urinish</button></p>}
    {data?.error && <p role="alert">{taskMessage(data.error)}</p>}
    {data?.output && <pre>{data.output}</pre>}
    {data && !data.output && !data.error && <p>Saqlangan natija yo‘q.</p>}
  </details>;
}
