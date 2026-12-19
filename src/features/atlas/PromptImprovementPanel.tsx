import { useEffect, useRef, useState } from 'react';
import { agentApi } from '../../services/agentApi';
import type { BackendAgent } from '../../services/agentApi';
import { proposeAgentPrompt } from '../../services/atlasApi';
import type { PromptProposal } from '../../services/atlasApi';
import { useOwnerSession } from '../../services/apiClient';
import { PromptProposalCard } from './PromptProposalCard';

export function PromptImprovementPanel() {
  return useOwnerSession() ? <ImprovementPanel /> : null;
}

function ImprovementPanel() {
  const [agents, setAgents] = useState<BackendAgent[]>([]);
  const [agentId, setAgentId] = useState('');
  const [instruction, setInstruction] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const lock = useRef(false);
  const [proposal, setProposal] = useState<{ data: PromptProposal; instruction: string } | null>(null);

  useEffect(() => {
    let cancelled = false;
    agentApi.list().then((items) => { if (!cancelled) setAgents(items.filter((agent) => agent.catalogKey !== 'atlas')); })
      .catch(() => { if (!cancelled) setError('Could not load agents'); });
    return () => { cancelled = true; };
  }, []);

  async function generate() {
    if (lock.current || proposal || !agentId || !instruction.trim()) return;
    lock.current = true; setBusy(true); setError('');
    try {
      const data = await proposeAgentPrompt(agentId, instruction.trim());
      setProposal({ data, instruction: instruction.trim() });
    } catch { setError('Could not generate proposal'); }
    finally { lock.current = false; setBusy(false); }
  }

  return <details className="prompt-improvement-panel">
    <summary>Improve agent prompt</summary>
    <select aria-label="Select agent" value={agentId} disabled={busy || !!proposal} onChange={(e) => setAgentId(e.target.value)}>
      <option value="">Select agent</option>{agents.map((agent) => <option key={agent.id} value={agent.id}>{agent.name}</option>)}
    </select>
    <textarea aria-label="Improvement instructions" placeholder="What should Atlas improve?" value={instruction} maxLength={2000} disabled={busy || !!proposal} onChange={(e) => setInstruction(e.target.value)} />
    <p>The current agent prompt will be sent to your connected ChatGPT account.</p>
    {error && <p role="alert">{error}</p>}
    <button disabled={busy || !!proposal || !agentId || !instruction.trim()} onClick={() => void generate()}>{busy ? 'Generating...' : 'Generate proposal'}</button>
    {proposal && <PromptProposalCard proposal={proposal.data} instruction={proposal.instruction} />}
  </details>;
}
