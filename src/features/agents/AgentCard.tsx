import type { OfficeActivity } from '../../services/officeApi';
import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";

import { Card } from "../../components/ui/Card";
import { departments } from "./agentsCatalog";

import type { AgentDefinition } from "./agents.types";
import { agentStatusLabel, effectiveOperation } from './agentStatus';

interface AgentCardProps {
  agent: AgentDefinition;
  activity?: OfficeActivity;
  status: "ACTIVE" | "INACTIVE";
}

export function AgentCard({ agent, status, activity }: AgentCardProps) {
  const Icon = agent.icon;

  return (
    <Link to={`/agents/${agent.id}`} className="agent-card-link">
      <Card className="agent-card">
        <div className="agent-card-header">
          <div className="agent-icon" style={{ color: agent.color }}>
            <Icon size={23} strokeWidth={1.7} />
          </div>
          <span className="agent-department">{departments[agent.department]}</span>
        </div>
        <h3>{agent.name}</h3>
        <p>{agent.description}</p>
        {activity?.assigned && <p>{activity.assigned.description}</p>}
        {activity?.assigned?.detail && <p>{activity.assigned.detail}</p>}
        {activity && <small>
          {activity.open.length} ta ochiq · {activity.metrics?.completed ?? 0} ta bajarilgan ijro (30 kun)
        </small>}
        <div className="agent-card-footer">
          <span>{activity ? agentStatusLabel(effectiveOperation(activity)) : status === "ACTIVE" ? "Faol" : "Faol emas"}</span>
          <ChevronRight size={16} />
        </div>
      </Card>
    </Link>
  );
}
