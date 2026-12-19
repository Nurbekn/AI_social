import { useEffect, useState } from "react";
import { FilePenLine, History, Save } from "lucide-react";

import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Textarea } from "../../components/ui/Textarea";
import { agentApi } from "../../services/agentApi";
import type { BackendAgent } from "../../services/agentApi";
import { AgentIntelligencePanel } from "./AgentIntelligencePanel";
import { ApiError } from "../../services/apiClient";


interface Props {
  agent: BackendAgent;
}

export function AgentPromptEditor({ agent }: Props) {
  const [saved, setSaved] = useState(agent);
  const savedPrompt = saved.systemPrompt;
  const [prompt, setPrompt] = useState(savedPrompt);
  const [showHistory, setShowHistory] = useState(false);
  const [history, setHistory] = useState<Awaited<ReturnType<typeof agentApi.history>>>();
  const [historyError, setHistoryError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const hasChanges = prompt.trim() !== savedPrompt;
  const canSave = hasChanges && prompt.trim().length > 0 && prompt.trim().length <= 12000;

  useEffect(() => {
    if (!showHistory) return;
    let active = true;
    agentApi.history(saved.id).then((versions) => {
      if (active) { setHistory(versions); setHistoryError(false); }
    }).catch(() => { if (active) setHistoryError(true); });
    return () => { active = false; };
  }, [saved.id, saved.promptRevision, showHistory]);

  async function handleSave() {
    if (!canSave || busy) return;
    setBusy(true);
    setError("");
    try {
      const updated = await agentApi.updatePrompt(saved.id, prompt, saved.promptRevision);
      setSaved(updated);
      setPrompt(updated.systemPrompt);
    } catch (error) {
      setError(error instanceof ApiError && error.status === 409
        ? "Serverdagi versiya o‘zgargan. Qayta yuklab, o‘zgarishlarni tekshiring."
        : "Sozlamalarni saqlab bo‘lmadi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card className="agent-config-card">
      <header className="agent-config-header">
        <div>
          <h2><FilePenLine size={20} /> Prompt Studio</h2>
          <p>Agentning ishlash uslubini boshqaring.</p>
        </div>
        <span className="agent-config-status">{hasChanges ? "Saqlanmagan" : "O‘zgarish yo‘q"}</span>
      </header>

      <label htmlFor="agent-system-prompt" className="agent-field-label">System Prompt</label>
      <Textarea
        id="agent-system-prompt"
        className="agent-prompt-input"
        value={prompt}
        disabled={busy}
        maxLength={12000}
        rows={12}
        spellCheck={false}
        onChange={(event) => setPrompt(event.target.value)}
      />

      <div className="agent-config-meta">
        <span>{prompt.length} / 12000 belgi</span>
        <span>Saqlangan versiya {saved.promptRevision}</span>
      </div>

      <div className="agent-config-actions">
        <Button
          variant="ghost"
          disabled={busy || !hasChanges}
          onClick={() => {
            setPrompt(savedPrompt);
          }}
        >
          Bekor qilish
        </Button>
        <Button disabled={busy || !canSave} onClick={handleSave}>
          <Save size={16} /> Saqlash
        </Button>
      </div>

      {error && <p role="alert">{error}</p>}
      <div className="agent-history-section">
        <Button variant="ghost" aria-expanded={showHistory} onClick={() => setShowHistory((current) => !current)}>
          <History size={18} /> Version History ({saved.promptRevision - 1})
        </Button>
        {showHistory && (
          <div className="agent-prompt-history">
            {historyError ? <p role="alert">Tarixni yuklab bo‘lmadi.</p> :
              !history ? <p role="status">Tarix yuklanmoqda...</p> :
              history.length === 0 && <p>Oldingi versiyalar mavjud emas.</p>}
            {history?.map((version) => (
              <div className="agent-version" key={version.id}>
                <div>
                  <strong>Oldingi versiya {version.revision}</strong>
                  <p>{new Date(version.archivedAt).toLocaleString()}</p>
                </div>
                <Button variant="secondary" disabled={busy} onClick={() => setPrompt(version.prompt)}>Tiklash</Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {agent.catalogKey !== "atlas" && <AgentIntelligencePanel id={agent.id} activePrompt={savedPrompt}
        draftPrompt={prompt} disabled={busy} stagePrompt={setPrompt} />}
    </Card>
  );
}
