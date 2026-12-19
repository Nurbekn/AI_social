import { useRef, useState } from 'react';
import type { PromptProposal } from '../../services/atlasApi';
import { approvalApi } from '../../services/approvalApi';

interface Props { proposal: PromptProposal; instruction: string; }

export function PromptProposalCard({ proposal, instruction }: Props) {
  const [approvalId, setApprovalId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState('');
  const [error, setError] = useState('');
  const lock = useRef(false);

  async function run(action: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { await action(); }
    catch { setError('Operation failed. Check the approval and agent revision before retrying.'); }
    finally { lock.current = false; setBusy(false); }
  }

  function requestApproval() {
    void run(async () => {
      const approval = await approvalApi.createPromptChange({ agentId: proposal.agentId, expectedRevision: proposal.expectedRevision, proposedPrompt: proposal.proposedPrompt, reason: instruction });
      if (!approval.id || approval.status !== 'PENDING') throw new Error('Invalid approval');
      setApprovalId(approval.id);
    });
  }

  function decide(approved: boolean) {
    if (!approvalId || result) return;
    void run(async () => {
      if (approved) { await approvalApi.approve(approvalId); setResult('Approval submitted. Refresh agent to verify.'); }
      else { await approvalApi.reject(approvalId); setResult('Proposal rejected'); }
    });
  }

  return <section className="prompt-proposal-card">
    <h3>{proposal.agentName} — Prompt Improvement</h3>
    <p>Based on revision {proposal.expectedRevision}</p>
    <details><summary>Current prompt</summary><pre>{proposal.currentPrompt}</pre></details>
    <details open><summary>Proposed prompt</summary><pre>{proposal.proposedPrompt}</pre></details>
    <small>{proposal.model}</small>
    {error && <p role="alert">{error}</p>}{result && <p role="status">{result}</p>}
    {!approvalId && !result && <button disabled={busy} onClick={requestApproval}>Submit for approval</button>}
    {approvalId && !result && <div className="prompt-proposal-actions"><button disabled={busy} onClick={() => decide(false)}>Reject</button><button disabled={busy} onClick={() => decide(true)}>Approve changes</button></div>}
  </section>;
}
