import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { SelectMenu } from "../../components/ui/SelectMenu";
import { Textarea } from "../../components/ui/Textarea";
import { agentIntelligenceApi as api } from "../../services/agentIntelligenceApi";
import type { AgentMemory, AgentMemoryInput } from "../../services/agentIntelligenceApi";

export function AgentMemoryPanel({ agentId, brands }: { agentId: string; brands: Array<{ id: string; name: string }> }) {
  const empty = { agentId, brandId: null, kind: "knowledge", content: "", provenance: "" };
  const [items, setItems] = useState<AgentMemory[]>([]);
  const [draft, setDraft] = useState<AgentMemoryInput>(empty);
  const [editing, setEditing] = useState<string>();
  const [loaded, setLoaded] = useState(false);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function load(after?: string) {
    const page = await api.memories(after);
    setItems((current) => after ? [...current, ...page] : page);
    setLoaded(true);
    setMore(page.length === 100);
  }

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    try { await action(); }
    catch { setError("Xotira bilan ishlashda xatolik yuz berdi."); }
    finally { setBusy(false); }
  }

  return <details onToggle={(event) => {
    if (event.currentTarget.open && !loaded) void run(() => load());
  }}>
    <summary>Agent xotirasi</summary>
    {error && <p role="alert">{error}</p>}
    <form className="agent-builder-form" onSubmit={(event) => {
      event.preventDefault();
      void run(async () => {
        await api.saveMemory(draft, editing);
        setDraft(empty);
        setEditing(undefined);
        await load();
      });
    }}>
      <SelectMenu label="Xotira doirasi" value={draft.agentId ?? ""} onChange={(value) => setDraft({ ...draft, agentId: value || null })}
        options={[{ value: agentId, label: "Joriy agent" }, { value: "", label: "Jamoa" }]} />
      <SelectMenu label="Xotira brendi" value={draft.brandId ?? ""} onChange={(value) => setDraft({ ...draft, brandId: value || null })}
        options={[{ value: "", label: "Brendsiz" }, ...brands.map(({ id, name }) => ({ value: id, label: name }))]} />
      <SelectMenu label="Xotira turi" value={draft.kind} onChange={(kind) => setDraft({ ...draft, kind })}
        options={[
          { value: "knowledge", label: "Bilim" }, { value: "preference", label: "Owner ko‘rsatmasi" },
          { value: "lesson", label: "Tajriba" }, { value: "work", label: "Bajarilgan ish" },
        ]} />
      <label className="agent-form-field">Xotira matni
        <Textarea required rows={3} maxLength={2000} value={draft.content} onChange={(event) => setDraft({ ...draft, content: event.target.value })} />
      </label>
      <label className="agent-form-field">Manba yoki ishga havola
        <input required maxLength={500} value={draft.provenance} onChange={(event) => setDraft({ ...draft, provenance: event.target.value })} />
      </label>
      <Button type="submit" variant="secondary" disabled={busy || !draft.content.trim() || !draft.provenance.trim()}>
        {editing ? "O‘zgarishni saqlash" : "Xotira qo‘shish"}
      </Button>
      {editing && <Button variant="ghost" onClick={() => { setDraft(empty); setEditing(undefined); }}>Bekor qilish</Button>}
    </form>
    {items.filter((item) => !item.agentId || item.agentId === agentId).map((item) => <div className="agent-version" key={item.id}>
      <div>
        <strong>{item.content}</strong>
        <p>{item.provenance} · {new Date(item.updatedAt).toLocaleString()}</p>
        <p>{item.agentId ? "Joriy agent" : "Jamoa"} · {brands.find(({ id }) => id === item.brandId)?.name ?? "Brendsiz"}</p>
      </div>
      <Button variant="secondary" disabled={busy} onClick={() => {
        const { agentId, brandId, kind, content, provenance } = item;
        setDraft({ agentId, brandId, kind, content, provenance });
        setEditing(item.id);
      }}>Tahrirlash</Button>
      <Button variant="ghost" disabled={busy} onClick={() => {
        if (!window.confirm("Xotirani o‘chirasizmi?")) return;
        void run(async () => {
          await api.archiveMemory(item.id);
          if (editing === item.id) { setDraft(empty); setEditing(undefined); }
          await load();
        });
      }}>O‘chirish</Button>
    </div>)}
    {more && <Button variant="ghost" disabled={busy} onClick={() => void run(() => load(items.at(-1)?.id))}>Ko‘proq ko‘rsatish</Button>}
  </details>;
}
