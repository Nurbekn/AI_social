import { useEffect, useState } from 'react';
import { ListChecks, Plus } from 'lucide-react';
import { meetingApi, type MeetingDecision, type MeetingSession } from '../../services/meetingApi';
import type { OfficeActivity } from '../../services/officeApi';
import { AtlasExecutionCard } from '../atlas/AtlasExecutionCard';

type Props = { meeting: MeetingSession; agents: OfficeActivity[] };

export function MeetingDecisions({ meeting, agents }: Props) {
  const [agentId, setAgentId] = useState('');
  const [task, setTask] = useState('');
  const [deliverable, setDeliverable] = useState('');
  const [decisions, setDecisions] = useState<MeetingDecision[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const available = agents.filter(agent => agent.status === 'ACTIVE' && agent.catalogKey !== 'atlas' && agent.id !== '00000000-0000-4000-8000-000000000001');

  useEffect(() => {
    let cancelled = false;
    meetingApi.decisions(meeting.id).then(data => { if (!cancelled) setDecisions(data); }).catch(() => { if (!cancelled) setError('Could not load decisions'); });
    return () => { cancelled = true; };
  }, [meeting.id]);

  async function create() {
    if (busy || !agentId || !task.trim() || !deliverable.trim()) return;
    setBusy(true); setError('');
    try {
      await meetingApi.createDecision(meeting.id, agentId, task.trim(), deliverable.trim());
      setDecisions(await meetingApi.decisions(meeting.id));
      setTask(''); setDeliverable('');
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not create decision'); }
    finally { setBusy(false); }
  }

  return <section className="meeting-decisions">
    <header className="decision-header"><ListChecks size={22} /><div><h2>CEO Decisions</h2><p>{meeting.topic}</p></div></header>
    {meeting.status === 'ENDED' && <div className="decision-form">
      <label>Mas’ul xodim</label><select value={agentId} onChange={event => setAgentId(event.target.value)}><option value="">Xodimni tanlang</option>{available.map(agent => <option key={agent.id} value={agent.id}>{agent.name}</option>)}</select>
      <label>Topshiriq</label><textarea value={task} maxLength={1500} placeholder="Xodim nima qilishi kerak?" onChange={event => setTask(event.target.value)} />
      <label>Kutilayotgan natija</label><textarea value={deliverable} maxLength={500} placeholder="Qanday natija topshirishi kerak?" onChange={event => setDeliverable(event.target.value)} />
      <button className="ui-button ui-button--primary" disabled={busy || !available.some(agent => agent.id === agentId) || !task.trim() || !deliverable.trim()} onClick={() => void create()}><Plus size={18} />{busy ? 'Yaratilmoqda...' : 'Topshiriq yaratish'}</button>
    </div>}
    {error && <p role="alert">{error}</p>}
    <div className="decision-list">{decisions.map(decision => <div key={decision.id} className="decision-card"><AtlasExecutionCard execution={{ type: 'WORKFLOW', workflowId: decision.id }} request={decision.objective} /></div>)}</div>
  </section>;
}
