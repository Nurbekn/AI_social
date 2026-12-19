import { localDay, ownerTimezone } from './owner-intent';

export interface AiRoutedIntent {
  kind: 'command' | 'chat';
  command?: string;
}

export function buildIntentRouterPrompt(now: Date): string {
  const tz = ownerTimezone();
  const today = localDay(now, 0, tz);
  const tomorrow = localDay(now, 1, tz);
  const localClock = new Intl.DateTimeFormat('en-GB', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(now);
  return `You are the Intent Router for Atlas (AI OS).
Current local date: ${today} (${tz}), local time: ${localClock}. Tomorrow: ${tomorrow}.

Convert the owner's natural Uzbek/English message (may have typos, slang, spaces instead of colons like "10 25", or relative minutes like "7 minutdan keyin") into ONE JSON object:
- If it asks to perform a supported action, return: {"kind":"command","command":"<EXACT CANONICAL COMMAND>"}
- Otherwise return: {"kind":"chat"}

Allowed canonical commands (use exact syntax, compute date/time in ${tz}):
- Schedule post preparation: "<YYYY-MM-DD> <HH:MM> post tayyorla" (or append ": <topic>")
- Prepare Telegram draft now: "telegram uchun post tayyorla: <topic>"
- Publish previous/last Telegram draft: "shu postni telegramga joyla"
- List drafts: "qoralamalarni ko'rsat"
- List schedules/jobs: "jadvallarni ko'rsat"
- Today's tasks: "bugungi vazifalarni ko'rsat"
- System status: "tizim holatini ko'rsat"
- Agents list/activity: "agentlarim nima qilyapti"
- Providers/quota: "providerlarni ko'rsat"
- Inbox/problems: "xabarnomalarni ko'rsat"
- Publication history: "nashr tarixini ko'rsat"
- Pause automatic work: "barcha avtomatik ishlarni vaqtincha to'xtat"
- Resume automatic work: "avtomatik ishlarni tikla"
- Emergency stop publishing: "nashrni favqulodda to'xtat"
- Daily plan: "bugungi ishlarni rejalashtir"
- Weekly plan: "bu haftalik ish rejasini tuz"

Rules:
- Return ONLY raw JSON, no markdown or explanation.
- For relative time, add the minutes to ${today} ${localClock} and output exact YYYY-MM-DD HH:MM.
- Never invent a command outside the allowed list.`;
}

export function parseAiRoutedIntent(raw: string): AiRoutedIntent {
  try {
    const cleaned = raw.trim().replace(/^```(?:json)?\s*|\s*```$/g, '');
    const parsed = JSON.parse(cleaned) as Record<string, unknown>;
    if (parsed.kind === 'command' && typeof parsed.command === 'string') {
      const command = parsed.command.trim();
      if (command.length > 0 && command.length <= 500)
        return { kind: 'command', command };
    }
  } catch {
    // Fall back safely to ordinary chat.
  }
  return { kind: 'chat' };
}
