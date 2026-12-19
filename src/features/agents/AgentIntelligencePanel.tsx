import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { Textarea } from "../../components/ui/Textarea";
import { SelectMenu } from "../../components/ui/SelectMenu";
import { agentIntelligenceApi as api } from "../../services/agentIntelligenceApi";
import type { AgentRole, AgentStudio } from "../../services/agentIntelligenceApi";
import { AgentMemoryPanel } from "./AgentMemoryPanel";

interface Props {
  id: string;
  activePrompt: string;
  draftPrompt: string;
  disabled: boolean;
  stagePrompt: (value: string) => void;
}

export function AgentIntelligencePanel({ id, activePrompt, draftPrompt, disabled, stagePrompt }: Props) {
  const [open, setOpen] = useState(false);
  const [studio, setStudio] = useState<AgentStudio>();
  const [role, setRole] = useState<AgentRole>();
  const [brands, setBrands] = useState<Array<{ id: string; name: string }>>([]);
  const [brandId, setBrandId] = useState("");
  const [task, setTask] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof api.preview>>>();

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await action(); }
    catch { setError("Sozlamalarni yuklash yoki saqlash amalga oshmadi. Qayta urinib ko‘ring."); }
    finally { setBusy(false); }
  }

  function load(current: AgentStudio) {
    setStudio(current);
    const { personality, remit, deliverable } = current.role;
    setRole({ personality, remit, deliverable });
  }

  return <div className="agent-history-section">
    <Button variant="ghost" aria-expanded={open} onClick={() => {
      setOpen(!open);
      if (!open && !studio) void run(async () => {
        const [settings, availableBrands] = await Promise.all([api.settings(id), api.brands()]);
        load(settings);
        setBrands(availableBrands);
      });
    }}>Rol va kontekst</Button>
    {open && <div className="agent-prompt-history">
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">Yuklanmoqda...</p>}
      {studio && role && <>
        <form className="agent-builder-form" onSubmit={(event) => {
          event.preventDefault();
          void run(async () => load(await api.role(id, role, studio.roleRevision)));
        }}>
          <h3>Rol tavsifi · v{studio.roleRevision}</h3>
          {([
            ["personality", "Ishlash uslubi", 300],
            ["remit", "Vazifalar va talablar", 2000],
            ["deliverable", "Kutilgan natija", 500],
          ] as const).map(([key, label, maxLength]) => <label className="agent-form-field" key={key}>
            {label}<Textarea required maxLength={maxLength} rows={3} value={role[key]}
              disabled={busy} onChange={(event) => setRole({ ...role, [key]: event.target.value })} />
          </label>)}
          <Button type="submit" variant="secondary" disabled={busy}>Rolni saqlash</Button>
        </form>
        {studio.proposal && <details>
          <summary>Tavsiya etilgan prompt · v{studio.proposal.version}</summary>
          <label className="agent-form-field">Faol prompt<Textarea readOnly value={activePrompt} rows={5} /></label>
          <label className="agent-form-field">Taklif<Textarea readOnly value={studio.proposal.prompt} rows={5} /></label>
          <Button variant="secondary" disabled={disabled || busy} onClick={() => {
            if (activePrompt === draftPrompt || window.confirm("Joriy qoralamani taklif bilan almashtirasizmi?"))
              stagePrompt(studio.proposal!.prompt);
          }}>Qoralamaga olish</Button>
        </details>}
        <details>
          <summary>Sinov muhiti</summary>
          <p>Sinov kontekst va natija formatini tekshiradi. Model va vositalar ishga tushirilmaydi.</p>
          <div className="agent-builder-form">
            <SelectMenu label="Sinov brendi" value={brandId} onChange={setBrandId}
              options={[{ value: "", label: "Brendsiz" }, ...brands.map(({ id, name }) => ({ value: id, label: name }))]} />
            <label className="agent-form-field">Sinov topshirig‘i
              <Textarea value={task} maxLength={8000} rows={3} onChange={(event) => setTask(event.target.value)} />
            </label>
            <Button variant="secondary" disabled={busy || !task.trim() || !draftPrompt.trim()} onClick={() =>
              void run(async () => { setPreview(await api.preview(id, task, draftPrompt, brandId || undefined)); })
            }>Kontekstni tekshirish</Button>
          </div>
          {preview && <>
            <p role="status">Sinov natijasi · {preview.operatingMode} · {preview.contextReferences.length} ta manba</p>
            <p>Ruxsatli vositalar · {preview.tools.map(({ name }) => name).join(", ") || "Mavjud emas"}</p>
            <Textarea aria-label="Sinov konteksti" readOnly rows={10} value={preview.messages.map(({ role, content }) => `[${role}]\n${content}`).join("\n\n")} />
          </>}
        </details>
        <AgentMemoryPanel agentId={id} brands={brands} />
      </>}
    </div>}
  </div>;
}
