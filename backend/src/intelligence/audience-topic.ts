const topics = [
  { topic: 'AI Agents', pattern: /\b(agent|agents|agentlar|agentic|langgraph|crew.?ai)\b/i },
  { topic: 'AI Tools', pattern: /\b(chatgpt|gemini|claude|codex|cursor|antigravity)\b/i },
  { topic: 'Web Development', pattern: /\b(react|nextjs|next\.js|node\.js|nodejs|nestjs|frontend|backend|javascript|typescript)\b/i },
  { topic: 'Linux & DevOps', pattern: /\b(linux|ubuntu|docker|kubernetes|devops|nginx)\b/i },
  { topic: 'Hardware & IoT', pattern: /\b(arduino|esp32|raspberry|hardware|iot|router|chip|mikrokontroller)\b/i },
  { topic: 'Career & Learning', pattern: /\b(kurs|kurslar|course|roadmap|career|junior|internship|portfolio)\b/i },
];
export function detectAudienceTopic(text: string) {
  const normalized = text.normalize('NFKC').toLowerCase().replace(/[‘’ʻʼ`]/g, "'").trim();
  if (normalized.length < 5 || normalized.length > 1500) return null;
  if (/password|parol|otp|api[_ -]?key|token|пароль/i.test(normalized)) return null;
  if (!(normalized.includes('?') || /\b(qanday|qanaqa|nega|qayerdan|how|why|what|which)\b/i.test(normalized))) return null;
  const topic = topics.find(item => item.pattern.test(normalized));
  if (!topic) return null;
  return { topic: topic.topic, category: 'question', summary: `${topic.topic} mavzusida auditoriya savoli.` };
}
