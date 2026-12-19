import { Bot, Orbit } from "lucide-react";

import type { AgentDefinition, CustomAgent } from "./agents.types";

export function getDefaultPrompt(agent: AgentDefinition): string {
  return [
    `Sen professional ${agent.name} agentisan.`,
    agent.description,
    "Asosiy vazifalaring:",
    ...agent.responsibilities.map((item) => `- ${item}`),
    "Ko'nikmalaring:",
    ...agent.capabilities.map((item) => `- ${item}`),
    "Brend uslubi va auditoriyasiga mos ishlagin.",
    "Aniq, sifatli va foydali natija tayyorla.",
    "Kerakli ma'lumot yetishmasa, buni ochiq ayt.",
  ].join("\n");
}

export function toAgentDefinition(agent: CustomAgent): AgentDefinition {
  return { ...agent, icon: Bot, color: "var(--accent)" };
}

export const atlasDefinition: AgentDefinition = {
  id: "atlas",
  name: "Atlas",
  department: "management",
  description: "AI jamoasining bosh direktori.",
  icon: Orbit,
  color: "var(--accent)",
  responsibilities: [
    "Foydalanuvchi topshiriqlarini tushunish",
    "Jamoaga vazifalarni taqsimlash",
    "Strategiya va rejalarni boshqarish",
    "Agentlar natijalarini nazorat qilish",
  ],
  capabilities: ["Agent orchestration", "Task planning", "Strategic reasoning", "Decision support"],
  restrictions: [
    "Foydalanuvchi ruxsatlarini chetlab o'tmaslik",
    "Ruxsatsiz xarajat qilmaslik",
    "Bajarilmagan ishni bajarildi deb ko'rsatmaslik",
  ],
};
