import { useCallback, useEffect, useState } from 'react';
import { Crown, Users, Send, Square } from 'lucide-react';
import { meetingApi, type MeetingSession } from '../../services/meetingApi';
import type { OfficeActivity } from '../../services/officeApi';
import { MeetingDecisions } from './MeetingDecisions';
import './meeting-room.css';

type Props = { agents: OfficeActivity[]; onMeetingChange: (ids: string[]) => void };

export function MeetingRoom({ agents, onMeetingChange }: Props) {
  const [topic, setTopic] = useState('');
  const [selected, setSelected] = useState<string[]>([]);
  const [question, setQuestion] = useState('');
  const [meeting, setMeeting] = useState<MeetingSession | null>(null);
  const [archive, setArchive] = useState<MeetingSession | null>(null);
  const [history, setHistory] = useState<Pick<MeetingSession, 'id' | 'topic' | 'status' | 'createdAt'>[]>([]);
  const [busy, setBusy] = useState(false);
  const [sending, setSending] = useState(false);
  const [speaker, setSpeaker] = useState('');
  const [error, setError] = useState('');
  const [ready, setReady] = useState(false);
  const active = meeting?.status === 'ACTIVE';
  const decisionMeeting = archive ?? meeting;
  const disabled = busy || sending || !ready;

  const refresh = useCallback(async () => {
    const data = await meetingApi.snapshot();
    setMeeting(data.meeting);
    setHistory(data.history);
    setBusy(data.busy);
    setSpeaker(data.speaker);
    setReady(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        if (!cancelled) await refresh();
      } catch {
        if (!cancelled) { setReady(false); setError('Meeting server unavailable'); }
      } finally {
        if (!cancelled) timer = setTimeout(poll, 3000);
      }
    }
    void poll();
    return () => { cancelled = true; clearTimeout(timer); };
  }, [refresh]);

  useEffect(() => { onMeetingChange(active && meeting ? meeting.participantIds : []); }, [active, meeting, onMeetingChange]);

  const available = agents.filter(agent => agent.status === 'ACTIVE' && !['running', 'reviewing'].includes(agent.operation));
  async function perform(action: () => Promise<unknown>) {
    setSending(true);
    setError('');
    try { await action(); await refresh(); return true; }
    catch (error) { setError(error instanceof Error ? error.message : 'Meeting operation failed'); return false; }
    finally { setSending(false); }
  }
  function toggleAgent(id: string) {
    setSelected(current => current.includes(id) ? current.filter(item => item !== id) : current.length < 4 ? [...current, id] : current);
  }
  function startMeeting() {
    const ids = available.filter(agent => selected.includes(agent.id)).map(agent => agent.id);
    if (!topic.trim() || !ids.length) return;
    void perform(() => meetingApi.start(topic.trim(), ids));
  }
  async function discuss() {
    if (!meeting || !question.trim()) return;
    const success = await perform(() => meetingApi.discuss(meeting.id, question.trim()));
    if (success) setQuestion('');
  }

  return <section className="meeting-room">
    <header className="meeting-header"><div className="meeting-identity"><Crown size={24} /><div><h2>CEO Meeting Room</h2><p>Executive team workspace</p></div></div><span className="meeting-state" data-active={!!active}>{active ? 'Live meeting' : 'Available'}</span></header>
    {error && <p role="alert">{error}</p>}
    {!active ? <div className="meeting-setup">
      <label>Majlis mavzusi</label><input value={topic} maxLength={200} placeholder="Bugungi majlis mavzusi..." onChange={event => setTopic(event.target.value)} />
      <h3>Xodimlarni tanlang ({selected.length}/4)</h3>
      <div className="meeting-participants">{available.map(agent => <button key={agent.id} type="button" data-selected={selected.includes(agent.id)} onClick={() => toggleAgent(agent.id)}><Users size={16} />{agent.name}</button>)}</div>
      <button className="ui-button ui-button--primary" disabled={disabled || !topic.trim() || !available.some(agent => selected.includes(agent.id))} onClick={startMeeting}><Users size={18} />Majlis boshlash</button>
    </div> : <>
      <div className="meeting-topic"><strong>{meeting.topic}</strong><span>{meeting.participantIds.length} ta agent</span></div>
      <div className="meeting-attendees"><span>👑 CEO</span>{meeting.participantIds.map(id => <span key={id}>{agents.find(agent => agent.id === id)?.name ?? id}</span>)}</div>
      <div className="meeting-transcript" aria-live="polite">{meeting.transcript.map((item, index) => <article className="meeting-message" data-error={item.error} key={index}><strong>{item.speaker}</strong><p>{item.content}</p></article>)}{speaker && <p className="meeting-thinking">{speaker} javob bermoqda...</p>}</div>
      <div className="meeting-composer"><textarea value={question} maxLength={1500} placeholder="Jamoaga savol bering..." onChange={event => setQuestion(event.target.value)} /><button className="ui-button ui-button--primary" disabled={disabled || !question.trim()} onClick={() => void discuss()}><Send size={16} />Yuborish</button></div>
      <button className="ui-button ui-button--secondary" disabled={disabled} onClick={() => void perform(() => meetingApi.end(meeting.id))}><Square size={16} />Majlisni yakunlash</button>
    </>}
    <details><summary>Majlislar tarixi ({history.length})</summary><div className="meeting-setup">{history.map(item => <button key={item.id} className="ui-button ui-button--secondary" onClick={() => void perform(async () => { setArchive(await meetingApi.get(item.id)); })}>{item.topic}{' · '}{new Date(item.createdAt).toLocaleDateString()}</button>)}</div>{archive && <div className="meeting-transcript"><h3>{archive.topic}</h3>{archive.transcript.map((item, index) => <article className="meeting-message" key={index} data-error={item.error}><strong>{item.speaker}</strong><p>{item.content}</p></article>)}</div>}</details>
    {decisionMeeting?.status === 'ENDED' && <MeetingDecisions key={decisionMeeting.id} meeting={decisionMeeting} agents={agents} />}
  </section>;
}
