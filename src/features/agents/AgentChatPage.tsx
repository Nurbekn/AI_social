import { SelectMenu } from "../../components/ui/SelectMenu";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Cpu, Plus, Settings2 } from "lucide-react";

import { CommandComposer } from "../../components/common/CommandComposer";
import { useAgentDefinition } from "./useAgentDefinition";
import { useState } from "react";
import { agentApi } from "../../services/agentApi";
import type { ModelPreference } from "../../types/model";
import { defaultChat, useAgentChatStore } from "./useAgentChatStore";
import { MODEL_PREFERENCES, MODEL_PREFERENCE_LABELS } from "../../types/model";


import "./agents.css";

export function AgentChatPage() {
  const { agentId } = useParams();
  const { agent, record, loading, error } = useAgentDefinition(agentId);
  const [run, setRun] = useState<{ route?: string; busy?: boolean; content?: string }>({});
  const chatKey = agentId ?? "";
  const chat = useAgentChatStore((state) => state.chats[chatKey] ?? defaultChat);
  const setDraft = useAgentChatStore((state) => state.setDraft);
  const clearDraft = useAgentChatStore((state) => state.clearDraft);
  const appendPrompt = useAgentChatStore((state) => state.appendPrompt);
  const setModel = useAgentChatStore((state) => state.setModel);

  if (!agent || !record) {
    return (
      <section className="agents-page">
        <h1>{loading ? "Agent yuklanmoqda..." : error ?? "Agent topilmadi"}</h1>
        <Link to="/agents">Virtual Office’ga qaytish</Link>
      </section>
    );
  }

  if (agent.id === "atlas") {
    return (
      <section className="agents-page">
        <h1>Atlas</h1>
        <Link to="/">Atlas Workspace’ni ochish</Link>
      </section>
    );
  }

  const Icon = agent.icon;
  const configuredModel = record.model.toLowerCase() as ModelPreference;
  const effectiveModel = chat.model === "default" ? configuredModel : chat.model;

  const busy = run.busy === true;

  async function submit() {
    if (!record || busy || !chat.draft.trim()) return;
    setRun({ route: agentId, busy: true });
    try {
      const result = await agentApi.run(record.id, chat.draft, chat.model === "default" ? undefined : chat.model);
      setRun({ route: agentId, content: result.status === "COMPLETED" ? result.output ?? result.status :
        [result.error ?? result.status, ...(result.result?.blockers ?? [])].join("\n") });
    } catch {
      setRun({ route: agentId, content: "Topshiriqni bajarib bo‘lmadi." });
    }
  }

  return (
    <section className="agent-chat-page">
      <header className="agent-chat-header">
        <div className="agent-chat-identity">
          <Link
            to={`/agents/${agent.id}`}
            className="agent-chat-icon-button"
            aria-label="Agent profiliga qaytish"
            title="Agent profili"
          >
            <ArrowLeft size={20} />
          </Link>
          <div className="agent-chat-avatar" style={{ color: agent.color }}><Icon size={23} /></div>
          <div className="agent-chat-name">
            <h1>{agent.name}</h1>
            <p>Individual Workspace</p>
          </div>
        </div>

        <div className="agent-chat-controls">
          <SelectMenu
          label="Chat modelini tanlash"
          value={chat.model}
          options={[{ value: "default" as const, label: `Default (${configuredModel})` }, ...MODEL_PREFERENCES.map((value) => ({ value, label: MODEL_PREFERENCE_LABELS[value] }))]}
          onChange={(value) => setModel(chatKey, value)} icon={<Cpu size={16} />}
        />
          <Link
            to={`/agents/${agent.id}`}
            className="agent-chat-icon-button"
            aria-label="Agent konfiguratsiyasi"
            title="Prompt va sozlamalar"
          >
            <Settings2 size={20} />
          </Link>
        </div>
      </header>

      <div className="agent-chat-workspace">
        <div className="agent-chat-welcome">
          <div className="agent-chat-hero" style={{ color: agent.color }}>
            <Icon size={42} strokeWidth={1.5} />
          </div>
          <h2>{agent.name}</h2>
          <p>{agent.description}</p>
        </div>

        <div className="agent-chat-suggestions">
          {agent.responsibilities.slice(0, 3).map((task, index) => (
            <button
              type="button"
              key={`${agent.id}-${index}`}
              className="agent-chat-suggestion"
              onClick={() => appendPrompt(chatKey, `${task} bo‘yicha yordam ber.`)}
            >
              <Plus size={16} />
              <span>{task}</span>
            </button>
          ))}
        </div>

        <CommandComposer
          value={chat.draft}
          status={record.status === "ACTIVE" ? "Agent Runtime" : "Agent faol emas"}
          busy={busy}
          onSubmit={record.status === "ACTIVE" ? submit : undefined}
          placeholder={`${agent.name}’ga topshiriq bering...`}
          onChange={(draft) => setDraft(chatKey, draft)}
          onClear={() => clearDraft(chatKey)}
        />

        {run.route === agentId && run.content && <p role="status" style={{ whiteSpace: "pre-wrap" }}>{run.content}</p>}
        <div className="agent-chat-meta">
          <span>Model tanlovi: {effectiveModel.toUpperCase()}</span>
          <span>Prompt v{record.promptRevision}</span>
          <span>Lokal draft</span>
        </div>
      </div>
    </section>
  );
}
