const PREFIX = 'AI yordamchi: ';
const MAX_QUICK_REPLY_LENGTH = 45;

export function formatSecretaryReply(text: string): string {
  const trimmed = text.trim();
  if (/^ai yordamchi:/i.test(trimmed)) return trimmed;
  return `${PREFIX}${trimmed}`;
}

export function normalizeQuickReplyText(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[ʻ’'`‘ʼ]/g, "'")
    .replace(/[!?.…,;:]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const COMBINED_GREETINGS = [
  'salom',
  'assalomu alaykum',
  'assalom',
  'salam',
  'privet',
  'hi',
  'hello',
];

const HOW_ARE_YOU_TRIGGERS = new Set([
  'qalesiz',
  'qalaysiz',
  'qandaysan',
  'qandaysiz',
  'qalay',
  'yaxshimisiz',
  'yaxshimisan',
  'tinchmisiz',
  'tinchmi',
  'ishlar yaxshimi',
  'nima gap',
  'nima gaplar',
  "zo'rmisiz",
  'zormisiz',
  'kak dela',
  'how are you',
]);

const COMBINED_GREETING_HOW_ARE_YOU_REPLY =
  'Assalomu alaykum, rahmat yaxshi! O‘zingiz yaxshimisiz? Nima xizmat, yozib qoldiring.';

const RULES: ReadonlyArray<{ triggers: ReadonlySet<string>; reply: string }> = [
  {
    triggers: new Set([
      ...COMBINED_GREETINGS,
      'xayrli tong',
      'xayrli kun',
      'xayrli kech',
      'hayrli tong',
      'hayrli kun',
      'hayrli kech',
    ]),
    reply: 'Assalomu alaykum, yaxshimisiz? Nima xizmat, qanday yordam bera olaman?',
  },
  {
    triggers: HOW_ARE_YOU_TRIGGERS,
    reply: 'Rahmat, yaxshi! O‘zingiz yaxshimisiz? Savolingiz bo‘lsa yozavering.',
  },
  {
    triggers: new Set([
      'rahmat',
      'raxmat',
      'katta rahmat',
      'tashakkur',
      'spasibo',
      'thanks',
      'thank you',
    ]),
    reply: 'Arzimaydi! Yana savol bo‘lsa bemalol yozavering.',
  },
  {
    triggers: new Set([
      'ok',
      'hop',
      'xop',
      "xo'p",
      'tushunarli',
      'mayli',
      'yaxshi',
      'bopti',
      "bo'pti",
      '👍',
      '👌',
    ]),
    reply: 'Tushunarli, rahmat! Kerak bo‘lsa yozib qoldiring.',
  },
  {
    triggers: new Set([
      'xayr',
      'hayr',
      "ko'rishguncha",
      'korishguncha',
      'poka',
      'bye',
    ]),
    reply: 'Xayr, kuningiz xayrli o‘tsin!',
  },
];

export function matchSecretaryQuickReply(text: string): string | null {
  const normalized = normalizeQuickReplyText(text);
  if (!normalized || normalized.length > MAX_QUICK_REPLY_LENGTH) return null;
  for (const rule of RULES) {
    if (rule.triggers.has(normalized)) return rule.reply;
  }
  for (const greeting of COMBINED_GREETINGS) {
    if (normalized.startsWith(greeting)) {
      const after = normalized.slice(greeting.length);
      if (!/^[\s,!?.]+/.test(after)) continue;
      const rest = after.replace(/^[\s,!?.]+/, '').trim();
      if (rest && HOW_ARE_YOU_TRIGGERS.has(rest)) {
        return COMBINED_GREETING_HOW_ARE_YOU_REPLY;
      }
    }
  }
  return null;
}
