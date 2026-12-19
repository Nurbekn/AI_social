import { AgentModelFields, type ModelSelection } from './AgentModelFields';
import '../system/settings.css';
import { SelectMenu } from "../../components/ui/SelectMenu";
import { useState } from "react";
import type { FormEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Bot, Plus } from "lucide-react";

import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { Textarea } from "../../components/ui/Textarea";
import { departments } from "./agentsCatalog";
import { agentApi } from "../../services/agentApi";
import { useOwnerSession } from "../../services/apiClient";
import { getDefaultPrompt, toAgentDefinition } from "./agentPrompts";

import type { AgentDepartment } from "./agents.types";

import "./agents.css";

export function AgentBuilderPage() {
  const [selection, setSelection] = useState<ModelSelection>({ model: 'AUTO', modelId: null });
  const navigate = useNavigate();
  const authorized = useOwnerSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [department, setDepartment] = useState<AgentDepartment>("creative");
  const [responsibilities, setResponsibilities] = useState("");

  const tasks = responsibilities.split("\n").map((item) => item.trim()).filter(Boolean);
  const canCreate = name.trim().length >= 2 && description.trim().length > 0 && tasks.length > 0;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!canCreate || busy || !authorized) return;
    setBusy(true);
    setError("");
    const input = { name: name.trim(), description: description.trim(), department, responsibilities: tasks };
    try {
      const systemPrompt = getDefaultPrompt(toAgentDefinition({ ...input, id: "", capabilities: [], restrictions: [] }));
      const agent = await agentApi.create({ ...input, systemPrompt, ...selection });
      navigate(`/agents/${agent.id}`);
    } catch {
      setError("Agentni yaratib bo‘lmadi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="agents-page agent-builder">
      <Link to="/agents" className="agent-back-link"><ArrowLeft size={18} /> Virtual Office</Link>
      <header className="agents-page-header">
        <h1>Agent Builder</h1>
        <p>Jamoangiz uchun yangi AI xodim yarating.</p>
      </header>

      <Card>
        <form className="agent-builder-form" onSubmit={handleSubmit}>
          <div className="agent-builder-icon"><Bot size={36} /></div>
          <label className="agent-form-field">
            Agent nomi
            <input
              value={name}
              required
              minLength={2}
              maxLength={60}
              placeholder="Masalan: SEO Specialist"
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <div className="agent-form-field"><span>Department</span><SelectMenu
          label="Department"
          value={department}
          options={Object.entries(departments).filter(([value]) => value !== "management").map(([value, label]) => ({ value, label }))}
          onChange={(value) => setDepartment(value as AgentDepartment)}
        /></div>
          <label className="agent-form-field">
            Qisqa tavsif
            <Textarea
              value={description}
              required
              maxLength={200}
              rows={3}
              placeholder="Agentning asosiy maqsadi..."
              onChange={(event) => setDescription(event.target.value)}
            />
          </label>
          <label className="agent-form-field">
            Vazifalari
            <Textarea
              value={responsibilities}
              required
              maxLength={3000}
              rows={6}
              placeholder="Har bir vazifani yangi qatorda yozing"
              onChange={(event) => setResponsibilities(event.target.value)}
            />
          </label>
          <AgentModelFields value={selection} disabled={busy} onChange={setSelection} />
          {!authorized && <Link to="/settings">Backend sessiyasini oching</Link>}
          {error && <p role="alert">{error}</p>}
          <Button type="submit" disabled={!canCreate || busy || !authorized}><Plus size={18} /> Agent yaratish</Button>
        </form>
      </Card>
    </section>
  );
}
