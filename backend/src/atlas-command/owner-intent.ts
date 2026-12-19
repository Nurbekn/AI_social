import { isUUID } from 'class-validator';
import { marketActions, marketIntent } from './market-intent';
import type { MarketIntent } from './market-intent';

export const ownerActions = {
  ...marketActions,
  agents: 'read',
  agent: 'read',
  run: 'read',
  inbox: 'read',
  growthReport: 'read',
  growthAudience: 'read',
  growthStrategy: 'direct',
  growthExperiment: 'direct',
  growthReply: 'direct',
  growthFeedback: 'direct',
  officeActivity: 'read',
  officeReport: 'read',
  officeInboxItem: 'read',
  officePlan: 'direct',
  officeAgenda: 'read',
  officeSchedule: 'direct',
  officePause: 'direct',
  officeReserve: 'read',
  officeOnboarding: 'direct',
  officeApproveBrand: 'direct',
  officeBlackout: 'direct',
  brands: 'read',
  publicationHistory: 'read',
  memory: 'read',
  revisions: 'read',
  drafts: 'read',
  draft: 'read',
  editDraft: 'direct',
  renderDraft: 'direct',
  prepareVisual: 'direct',
  prepareTelegramDraft: 'direct',
  publishTelegramDraft: 'direct',
  generateImage: 'direct',
  renderImage: 'direct',
  imageAssets: 'read',
  regenerateImagePrompt: 'direct',
  studioProjects: 'read',
  studioStatus: 'read',
  studioCarousel: 'direct',
  studioCreate: 'direct',
  studioRender: 'direct',
  studioHighlights: 'direct',
  studioTranslation: 'direct',
  studioStoryboard: 'direct',
  studioTranscribe: 'direct',
  studioSlide: 'direct',
  editorialIdea: 'direct',
  editorialAdapt: 'direct',
  jobs: 'read',
  today: 'read',
  policy: 'read',
  providers: 'read',
  status: 'read',
  blockers: 'read',
  workflows: 'read',
  workflow: 'read',
  startWorkflow: 'direct',
  assign: 'direct',
  plan: 'direct',
  pause: 'direct',
  cancel: 'direct',
  retry: 'direct',
  schedule: 'direct',
  moveJob: 'direct',
  cancelJob: 'direct',
  skipTomorrow: 'direct',
  stop: 'direct',
  resume: 'approval',
  setMode: 'approval',
  setAutoPublish: 'approval',
  stagePrompt: 'approval',
  rollback: 'approval',
  improvePrompt: 'proposal',
} as const;
type Action = keyof typeof ownerActions;
export interface OwnerIntent extends Partial<Omit<MarketIntent, 'action'>> {
  action: Action | 'chat' | 'clarify' | 'unsupported' | 'publish-guidance';
  uz: boolean;
  target?: string;
  text?: string;
  revision?: number;
  slide?: number;
  studioKind?: 'carousel' | 'video';
  studioPlatform?: 'telegram' | 'instagram';
  brand?: string;
  times?: Date[];
  preparation?: boolean;
  repeatDaily?: boolean;
  start?: boolean;
  officeKind?:
    | 'briefing'
    | 'meeting'
    | 'opportunities'
    | 'reserve'
    | 'event'
    | 'creative'
    | 'research'
    | 'growth-review'
    | 'growth-analytics'
    | 'growth-experiments';
  repeatDays?: number;
  clock?: string;
  day?: string;
  weekly?: boolean;
}

export function ownerTimezone() {
  const configured = process.env.OWNER_TIMEZONE || 'Asia/Tashkent';
  try {
    new Intl.DateTimeFormat('en', { timeZone: configured });
    return configured;
  } catch {
    return 'Asia/Tashkent';
  }
}

export function localDay(now: Date, offset = 0, timezone = ownerTimezone()) {
  const date = new Intl.DateTimeFormat('sv-SE', { timeZone: timezone }).format(
    now,
  );
  return new Date(Date.parse(date + 'T00:00:00Z') + offset * 86400000)
    .toISOString()
    .slice(0, 10);
}

export function localTime(
  day: string,
  time: string,
  timezone = ownerTimezone(),
) {
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    return;
  const wall = day + 'T' + time;
  const intended = Date.parse(wall + ':00Z');
  if (
    !Number.isFinite(intended) ||
    new Date(intended).toISOString().slice(0, 16) !== wall
  )
    return;
  const formatter = new Intl.DateTimeFormat('sv-SE', {
    timeZone: timezone,
    dateStyle: 'short',
    timeStyle: 'short',
    hourCycle: 'h23',
  });
  const formatted = (ms: number) =>
    formatter.format(new Date(ms)).replace(' ', 'T');
  const offsets = new Set(
    [-86400000, 0, 86400000].map((delta) => {
      const sample = intended + delta;
      return Date.parse(formatted(sample) + ':00Z') - sample;
    }),
  );
  const matching = [...offsets]
    .map((offset) => intended - offset)
    .filter((candidate) => formatted(candidate) === wall);
  if (matching.length === 1) return new Date(matching[0]);
}

export function parseOwnerIntent(
  message: string,
  now = new Date(),
): OwnerIntent {
  const command = message.trim().replace(/^(?:please|iltimos)[, ]+\s*/i, '');
  const normalized = command.replace(/[‘’ʻʼ`]/g, "'");
  const input = normalized.toLowerCase().replace(/[.!?]+$/, '');
  const uz =
    /\b(ko'rsat|ertaga|bugungi|har kuni|tekshir|tayyorla|yarat|to'xtat|ber|tahrirla|rejalashtir|yaxshila|qaytar|tikla|tasdiqla|bekor|qil|bajar|ko'chir|tushir|top|kuzat|tahlil|qiziqdi|qo'sh|tashla|nega)\b/.test(
      input,
    );
  const prepareTelegram = normalized.match(/^(?:telegram uchun post tayyorla|telegramga post yoz):\s*([\s\S]+)$/i);
  const prepareTelegramEnglish = normalized.match(/^(?:write|create|prepare)(?: a)? telegram (?:post|draft)(?: about| on|:)?\s+([\s\S]+)$/i);
  if (prepareTelegramEnglish) return { action: 'prepareTelegramDraft', uz: false, text: prepareTelegramEnglish[1].trim() };
  if (prepareTelegram) return { action: 'prepareTelegramDraft', uz: true, text: prepareTelegram[1].trim() };
  const publishTelegram = input.match(/^telegramga joyla (\S+) v([1-9]\d{0,8})$/);
  if (publishTelegram && isUUID(publishTelegram[1])) return { action: 'publishTelegramDraft', uz: true, target: publishTelegram[1], revision: Number(publishTelegram[2]) };
  if (/^(?:endi )?(?:shu postni |postni |shuni )?telegram(?:ga| kanalga) (?:joyla|nashr qil|tashla)$/.test(input)) return { action: 'publishTelegramDraft', uz: true };
  const idea = normalized.match(
    /^(?:prepare draft for brand (\S+) on (telegram|instagram) in (uzbek|english)|g'oyadan qoralama tayyorla (\S+) (telegram|instagram) (uz|en)):\s*(.+)$/i,
  );
  if (idea) {
    const target = idea[1] ?? idea[4];
    const channel = (idea[2] ?? idea[5]).toLowerCase() as
      'telegram' | 'instagram';
    const language = /^(uz|uzbek)$/i.test(idea[3] ?? idea[6]) ? 'uz' : 'en';
    return isUUID(target)
      ? {
          action: 'editorialIdea',
          uz,
          target,
          channel,
          language,
          text: idea[7],
        }
      : { action: 'clarify', uz };
  }
  const adapt = input.match(
    /^(?:adapt draft (\S+) for brand (\S+) on (telegram|instagram) in (uzbek|english)|qoralamani mosla (\S+) (\S+) (telegram|instagram) (uz|en))$/,
  );
  if (adapt) {
    const target = adapt[1] ?? adapt[5];
    const brand = adapt[2] ?? adapt[6];
    const channel = (adapt[3] ?? adapt[7]) as 'telegram' | 'instagram';
    const language = /^(uz|uzbek)$/.test(adapt[4] ?? adapt[8]) ? 'uz' : 'en';
    return isUUID(target) && isUUID(brand)
      ? {
          action: 'editorialAdapt',
          uz: uz || !!adapt[5],
          target,
          brand,
          channel,
          language,
        }
      : { action: 'clarify', uz };
  }
  const naturalAssignment = normalized.match(
    /^(research agent)ga (.+)ni topshir[.!?]*$/i,
  );
  if (naturalAssignment) {
    const task = naturalAssignment[2];
    return {
      action: 'assign',
      uz: true,
      target: naturalAssignment[1],
      text: task,
    };
  }
  if (/^(?:nega vazifa bajarilmadi|why did the task fail)$/.test(input))
    return { action: 'blockers', uz };
  const draftProject = /^(?:qoralamadan (carousel|video) tayyorla|create (carousel|video) from draft)[: ]+([a-f0-9-]+)$/i.exec(command);
  if (draftProject && isUUID(draftProject[3]))
    return { action: 'studioCreate', uz, target: draftProject[3].toLowerCase(),
      studioKind: (draftProject[1] ?? draftProject[2]).toLowerCase() as 'carousel' | 'video' };
  const carouselTopic = /^(telegram|instagram) uchun carousel tayyorla:? +(.+)$/i.exec(command);
  if (carouselTopic && !isUUID(carouselTopic[2].trim()))
    return { action: 'studioCreate', uz: true, studioKind: 'carousel',
      studioPlatform: carouselTopic[1].toLowerCase() as 'telegram' | 'instagram', text: carouselTopic[2].trim() };
  const creativeRequest =
    /^(?:post uchun rasm tayyorla|instagram uchun carousel tayyorla|shu mavzudan telegram uchun post tayyorla)(?: (.+))?$/.exec(
      input,
    );
  if (creativeRequest) {
    const target = creativeRequest[1];
    if (target && isUUID(target) && input.startsWith('post uchun'))
      return { action: 'renderImage', uz: true, target };
    if (target && isUUID(target) && input.startsWith('instagram uchun'))
      return { action: 'studioCarousel', uz: true, target };
    return { action: 'clarify', uz: true, text: input };
  }
  const hooks =
    /^(?:propose hook experiment for (.+) on (telegram|instagram)|(.+) uchun (telegram|instagram) hook tajribasini tayyorla)$/.exec(
      input,
    );
  if (hooks)
    return {
      action: 'growthExperiment',
      uz,
      target: hooks[1] ?? hooks[3],
      text: hooks[2] ?? hooks[4],
    };
  if (/^(?:try two hooks|ikki xil hookni sinab ko'raylik)$/.test(input))
    return { action: 'growthExperiment', uz, text: undefined };
  const growthCommands: Array<[RegExp, Action]> = [
    [
      /^(?:show growth report|weekly growth report|kanalim qanday rivojlanyapti|qaysi postlar yaxshi natija berdi|bu haftalik growth hisobotini ber)(?: (?:for )?(.+))?$/,
      'growthReport',
    ],
    [
      /^(?:show audience insights|show community questions|auditoriyamiz nimaga qiziqyapti|izohlardagi muhim savollarni ko'rsat)(?: (?:for )?(.+))?$/,
      'growthAudience',
    ],
    [
      /^(?:propose growth strategy for (.+)|(.+) uchun bir oylik growth strategiya tuz)$/,
      'growthStrategy',
    ],
    [
      /^(?:prepare community reply|izohga javob tayyorla) ([a-f0-9-]{36})$/,
      'growthReply',
    ],
    [
      /^(?:accept feedback opportunity|auditoriya mavzusini tasdiqla) ([a-f0-9-]{36})$/,
      'growthFeedback',
    ],
  ];
  for (const [pattern, action] of growthCommands) {
    const matched = pattern.exec(input);
    if (matched)
      return {
        action,
        target: matched[1] ?? matched[2],
        uz: uz || /^(kanalim|qaysi|auditoriyamiz)/.test(input),
      };
  }

  const weeklyPlan =
    /^(?:plan this week(?: for (.+))?|bu haftalik ish rejasini tuz(?: (.+))?)$/.exec(
      input,
    );
  const dailyPlan =
    /^(?:plan today(?: for (.+))?|bugungi ishlarni rejalashtir(?: (.+))?)$/.exec(
      input,
    );
  if (weeklyPlan || dailyPlan) {
    const plan = weeklyPlan ?? dailyPlan!;
    return {
      action: 'officePlan',
      uz,
      weekly: !!weeklyPlan,
      target: plan[1] ?? plan[2],
    };
  }
  if (
    /^(?:show (?:this week|weekly) (?:content|work) plan|bu haftalik kontent rejasini ko'rsat)$/.test(
      input,
    )
  )
    return { action: 'officeAgenda', uz };
  if (
    /^(?:what are my agents doing(?: today)?|bugun agentlarim nima qilyapti|agentlarim nima qilyapti)$/.test(
      input,
    )
  )
    return { action: 'officeActivity', uz: uz || input.includes('agentlarim') };
  if (
    /^(?:why is research agent (?:idle|not working)|nega research agent ishlamayapti)$/.test(
      input,
    )
  )
    return { action: 'officeActivity', uz, target: 'research' };
  if (
    /^(?:review copywriter performance|copywriterning ish sifatini tahlil qil)$/.test(
      input,
    )
  )
    return { action: 'officeActivity', uz, target: 'copywriter' };
  if (
    /^(?:show daily briefing|bugungi qisqa hisobotni ko'rsat|show weekly review|haftalik hisobotni ko'rsat|keyingi hafta strategiyamizni yaxshila)$/.test(
      input,
    )
  )
    return {
      action: 'officeReport',
      uz,
      weekly: /weekly|haftalik|strategiyamizni/.test(input),
    };
  if (
    /^(?:show today's most important problems|bugungi eng muhim muammolarni ko'rsat)$/.test(
      input,
    )
  )
    return { action: 'inbox', uz };
  const inboxItem = /^(?:show inbox item|inbox xabari) ([a-f0-9-]{36})$/.exec(
    input,
  );
  if (inboxItem && isUUID(inboxItem[1]))
    return {
      action: 'officeInboxItem',
      uz: uz || input.startsWith('inbox xabari'),
      target: inboxItem[1],
    };
  const pause =
    /^(?:pause automatic work|resume automatic work|barcha avtomatik ishlarni vaqtincha to'xtat|avtomatik ishlarni tikla)$/.exec(
      input,
    );
  if (pause)
    return { action: 'officePause', uz, start: /resume|tikla/.test(input) };
  const reserve =
    /^(?:show content reserve(?: for (.+))?|content bankda nechta tayyor post bor(?: (.+))?)$/.exec(
      input,
    );
  if (reserve)
    return {
      action: 'officeReserve',
      uz: uz || input.startsWith('content bankda'),
      target: reserve[1] ?? reserve[2],
    };
  const discover =
    /^(?:find new opportunities for (.+)|(.+) uchun yangi imkoniyatlarni top)$/.exec(
      input,
    );
  if (discover)
    return {
      action: 'officeSchedule',
      uz,
      target: discover[1] ?? discover[2],
      officeKind: 'opportunities',
    };
  const recurring =
    /^(?:schedule daily briefing|give me a short briefing every morning|menga har kuni ertalab qisqa hisobot ber)(?: (?:at )?(\d\d:\d\d))?$/.exec(
      input,
    );
  if (recurring)
    return {
      action: 'officeSchedule',
      uz,
      officeKind: 'briefing',
      repeatDays: 1,
      clock: recurring[1] ?? '09:00',
    };
  const weeklyReview =
    /^(?:schedule weekly review|haftalik hisobotni rejalashtir) (\d{4}-\d\d-\d\d) (\d\d:\d\d)$/.exec(
      input,
    );
  if (weeklyReview)
    return {
      action: 'officeSchedule',
      uz,
      officeKind: 'meeting',
      repeatDays: 7,
      day: weeklyReview[1],
      clock: weeklyReview[2],
    };
  const officeSchedule =
    /^(?:schedule office|ofisga rejalashtir) (briefing|meeting|reserve|opportunities|event|creative|research|growth-review|growth-analytics|growth-experiments) (\d{4}-\d\d-\d\d) (\d\d:\d\d) (once|daily|weekly)(?: (\S+))?(?:: (.+))?$/.exec(
      input,
    );
  if (officeSchedule)
    return {
      action: 'officeSchedule',
      uz,
      officeKind: officeSchedule[1] as OwnerIntent['officeKind'],
      day: officeSchedule[2],
      clock: officeSchedule[3],
      repeatDays:
        officeSchedule[4] === 'daily'
          ? 1
          : officeSchedule[4] === 'weekly'
            ? 7
            : 0,
      target: officeSchedule[5],
      text: officeSchedule[6],
    };
  if (
    /^(?:no automatic posts on sunday|yakshanba kuni avtomatik post chiqmasin)$/.test(
      input,
    )
  )
    return {
      action: 'officeBlackout',
      uz: uz || input.startsWith('yakshanba'),
    };
  const onboard =
    /^(?:onboard brand|brendni sozla) ([^:\n]+):\s*([\s\S]+)$/i.exec(
      normalized,
    );
  if (onboard)
    return {
      action: 'officeOnboarding',
      uz: uz || /^brend/i.test(input),
      target: onboard[1],
      text: onboard[2],
    };
  const approveBrand =
    /^(?:approve brand proposal|brend taklifini tasdiqla) (\S+)$/.exec(input);
  if (approveBrand)
    return isUUID(approveBrand[1])
      ? { action: 'officeApproveBrand', uz, target: approveBrand[1] }
      : { action: 'clarify', uz };
  const market = marketIntent(normalized);
  if (market) return { ...market, uz };
  const commands: Array<[RegExp, Action]> = [
    [
      /^(list agents|show agents|agentlarni ko'rsat|agentlarimni ko'rsat)$/,
      'agents',
    ],
    [/^(list brands|show brands|brendlarni ko'rsat)$/, 'brands'],
    [/^(check inbox|show inbox|xabarnomalarni ko'rsat)$/, 'inbox'],
    [
      /^(publication history|show publication history|nashr tarixini ko'rsat)$/,
      'publicationHistory',
    ],
    [
      /^(show creative projects|show content bank|content bankni ko'rsat|tayyor materiallarni ko'rsat)$/,
      'studioProjects',
    ],
    [/^(show drafts|list drafts|qoralamalarni ko'rsat)$/, 'drafts'],
    [/^(show schedules|list schedules|jadvallarni ko'rsat)$/, 'jobs'],
    [
      /^(show today's tasks|today's tasks|bugungi vazifalarni ko'rsat)$/,
      'today',
    ],
    [
      /^(show operating mode|show publication policy|ish rejimini ko'rsat)$/,
      'policy',
    ],
    [
      /^(show providers|provider status|providerlarni ko'rsat|kvotani ko'rsat)$/,
      'providers',
    ],
    [
      /^(system status|show system status|diagnose system|system diagnostics|tizimni tekshir|tizim holatini ko'rsat)$/,
      'status',
    ],
    [/^(show workflows|list workflows|jarayonlarni ko'rsat)$/, 'workflows'],
    [/^(emergency stop|stop publishing|nashrni favqulodda to'xtat)$/, 'stop'],
    [/^(resume publishing|nashrni tikla)$/, 'resume'],
    [
      /^(no automatic posts tomorrow|ertaga avtomatik post chiqmasin)$/,
      'skipTomorrow',
    ],
  ];
  for (const [pattern, action] of commands)
    if (pattern.test(input)) return { action, uz };
  const mode = input.match(
    /^(?:set mode|rejimni o'zgartir) (copilot|autonomous)$/,
  );
  if (mode) return { action: 'setMode', uz, text: mode[1] };
  const autoPublish = input.match(
    /^(?:set automatic publishing|avtomatik nashrni) (on|off|yoq|o'chir)$/,
  );
  if (autoPublish)
    return { action: 'setAutoPublish', uz, text: autoPublish[1] };
  const slide =
    /^(?:improve carousel slide|carousel slaydini yaxshila) ([1-6]) (\S+)$/.exec(
      input,
    );
  if (slide)
    return isUUID(slide[2])
      ? {
          action: 'studioSlide',
          uz,
          target: slide[2],
          slide: Number(slide[1]) - 1,
        }
      : { action: 'clarify', uz };
  const targeted: Array<[RegExp, Action]> = [
    [
      /^(?:show creative project|studio loyihasini ko'rsat) (.+)$/,
      'studioStatus',
    ],
    [/^(?:plan carousel|carousel tayyorla) (.+)$/, 'studioCarousel'],
    [
      /^(?:render creative project|videoni qayta montaj qil|carouselni render qil) (.+)$/,
      'studioRender',
    ],
    [
      /^(?:find video highlights|podkastdan klip tanla) (.+)$/,
      'studioHighlights',
    ],
    [
      /^(?:translate video transcript|video matnini tarjima qil) (.+)$/,
      'studioTranslation',
    ],
    [
      /^(?:plan short video|qisqa video rejasini tayyorla) (.+)$/,
      'studioStoryboard',
    ],
    [
      /^(?:transcribe source video|video transkriptini tayyorla) (.+)$/,
      'studioTranscribe',
    ],
    [/^(?:show agent|agentni ko'rsat) (.+)$/, 'agent'],
    [/^(?:show memory|xotirani ko'rsat) (.+)$/, 'memory'],
    [
      /^(?:show prompt revisions|prompt versiyalarini ko'rsat) (.+)$/,
      'revisions',
    ],
    [
      /^(?:(?:prepare|regenerate)(?: a| the)? visual brief for draft|vizual brif tayyorla) (.+)$/,
      'prepareVisual',
    ],
    [
      /^(?:regenerate(?: the)? image prompt for draft|rasm promptini qayta tayyorla) (.+)$/,
      'regenerateImagePrompt',
    ],
    [
      /^(?:(?:generate|regenerate)(?: an| the)? image for draft|rasm yarat) (.+)$/,
      'generateImage',
    ],
    [
      /^(?:render(?: a)? local graphic for draft|mahalliy grafika yarat) (.+)$/,
      'renderImage',
    ],
    [
      /^(?:show image assets for draft|qoralama rasmlarini ko'rsat) (.+)$/,
      'imageAssets',
    ],
    [/^(?:show draft|qoralamani ko'rsat) (.+)$/, 'draft'],
    [/^(?:show result|natijani ko'rsat) (.+)$/, 'run'],
    [/^(?:start workflow|jarayonni boshlash) (.+)$/, 'startWorkflow'],
    [
      /^(?:show workflow|diagnose workflow|jarayonni ko'rsat) (.+)$/,
      'workflow',
    ],
    [/^(?:pause task|vazifani pauza qil) (.+)$/, 'pause'],
    [/^(?:cancel task|vazifani bekor qil) (.+)$/, 'cancel'],
    [/^(?:retry task|vazifani qayta bajar) (.+)$/, 'retry'],
    [/^(?:cancel schedule|jadvalni bekor qil) (.+)$/, 'cancelJob'],
  ];
  for (const [pattern, action] of targeted) {
    const match = input.match(pattern);
    if (!match) continue;
    return ['agent', 'memory', 'revisions'].includes(action) || isUUID(match[1])
      ? { action, uz, target: match[1] }
      : { action: 'clarify', uz };
  }
  if (
    /^(?:(?:prepare|regenerate)(?: a| the)? visual brief|regenerate(?: the)? image prompt|vizual brif tayyorla|rasm promptini qayta tayyorla)$/.test(
      input,
    )
  )
    return { action: 'clarify', uz };
  const textual: Array<[RegExp, Action]> = [
    [/^(?:assign|topshiriq ber) ([^:\n]+):\s*([\s\S]+)$/i, 'assign'],
    [
      /^(?:render draft for|qoralama yarat) ([^:\n]+):\s*([\s\S]+)$/i,
      'renderDraft',
    ],
    [
      /^(?:plan workflow|run workflow|jarayonni rejalashtir|jarayonni ishga tushir):\s*([\s\S]+)$/i,
      'plan',
    ],
    [
      /^(?:improve prompt|promptni yaxshila) ([^:\n]+):\s*([\s\S]+)$/i,
      'improvePrompt',
    ],
    [
      /^(?:activate prompt|promptni tasdiqla) ([^:\n]+):\s*([\s\S]+)$/i,
      'stagePrompt',
    ],
    [
      /^(?:edit draft|qoralamani tahrirla) (\S+) v([1-9]\d{0,8}):\s*([\s\S]+)$/i,
      'editDraft',
    ],
    [/^(?:rollback prompt|promptni qaytar) (.+) v([1-9]\d{0,8})$/i, 'rollback'],
  ];
  for (const [pattern, action] of textual) {
    const match = command.match(pattern) ?? normalized.match(pattern);
    if (!match) continue;
    if (action === 'plan')
      return {
        action,
        uz,
        text: match[1].trim(),
        start: /^(run workflow|jarayonni ishga tushir)/.test(input),
      };
    const target = match[1].trim();
    if (action === 'rollback')
      return { action, uz, target, revision: Number(match[2]) };
    if (action === 'editDraft')
      return isUUID(target)
        ? {
            action,
            uz,
            target,
            revision: Number(match[2]),
            text: match[3].trim(),
          }
        : { action: 'clarify', uz };
    return { action, uz, target, text: match[2].trim() };
  }
  const move = input.match(
    /^(?:move schedule|jadvalni ko'chir) (\S+) (?:to )?(\d{4}-\d\d-\d\d) (\d\d:\d\d)$/,
  );
  if (move) {
    const time = localTime(move[2], move[3]);
    return isUUID(move[1]) &&
      time &&
      time > now &&
      +time <= +now + 30 * 86400000
      ? { action: 'moveJob', uz, target: move[1], times: [time] }
      : { action: 'clarify', uz };
  }
  const daily =
    /^(har kuni ertalab trendlarni tekshir|check trends every morning|har kuni ertalab yangiliklarni o'rgan|research news every morning)$/.test(
      input,
    );
  if (daily) {
    const today = localTime(localDay(now), '09:00');
    const first =
      today && today > now ? today : localTime(localDay(now, 1), '09:00');
    return first
      ? { action: 'schedule', uz, times: [first], repeatDaily: true }
      : { action: 'clarify', uz };
  }
  // Natural Uzbek relative or clock-based scheduling (e.g. "keyingi postni 10 25 da quysin", "7 minutdan keyin post qo'y")
  const hasPostWord = /\b(post|postni|keyingi post|keyingi postni)\b/.test(input);
  const hasScheduleVerb = /\b(qo'y|quysin|qo'ysin|chiqar|chiqarsin|joyla|joylasin|tashla|tashlasin|rejalashtir|tayyorla)\b/.test(input);
  if (hasPostWord && hasScheduleVerb && !/\b(ertaga|bugun|today|tomorrow)\b/.test(input)) {
    const relMinMatch = input.match(/\b(\d{1,3})\s*(?:minut|daqiqa|min)(?:dan)?\s*(?:keyin|keyimn|so'ng)\b/);
    if (relMinMatch) {
      const minutes = Number(relMinMatch[1]);
      if (minutes >= 1 && minutes <= 24 * 60) {
        return { action: 'schedule', uz: true, times: [new Date(now.getTime() + minutes * 60_000)], preparation: true };
      }
    }
    const clockMatch = input.match(/\b([01]?\d|2[0-3])[:\s]([0-5]\d)\b/);
    if (clockMatch) {
      const hh = clockMatch[1].padStart(2, '0');
      const mm = clockMatch[2];
      const day = /\b(ertaga|tomorrow)\b/.test(input) ? localDay(now, 1) : localDay(now);
      const time = localTime(day, `${hh}:${mm}`);
      if (time && time > now && +time <= +now + 30 * 86400000) {
        return { action: 'schedule', uz: true, times: [time], preparation: true };
      }
      return { action: 'clarify', uz: true };
    }
  }
  const preparation =
    /\b(post tayyorla|prepare (?:a |one |two |three |\d+ )?posts?)\b/.test(
      input,
    );
  const research = /^(schedule research|tadqiqotni rejalashtir)\b/.test(input);
  if (research || preparation) {
    const scheduleInput = input.split(': ').at(0) ?? input;
    if (
      /\b(?:do not|don't|never|without scheduling|lekin|ammo|rejalashtirma|tayyorlama|emas)\b/.test(
        scheduleInput,
      )
    )
      return { action: 'clarify', uz };
    if (
      preparation &&
      !research &&
      !/^(?:ertaga|bugun|tomorrow|today|prepare |\d{4}-\d\d-\d\d)/.test(
        scheduleInput,
      )
    )
      return { action: 'clarify', uz };
    const day = /\b(tomorrow|ertaga)\b/.test(scheduleInput)
      ? localDay(now, 1)
      : /\b(today|bugun)\b/.test(scheduleInput)
        ? localDay(now)
        : scheduleInput.match(/\b\d{4}-\d\d-\d\d\b/)?.[0];
    let clocks = [...scheduleInput.matchAll(/\b\d\d:\d\d\b/g)].map(
      ([time]) => time,
    );
    if (
      !clocks.length &&
      preparation &&
      /^(?:ertaga uchta post tayyorla|tomorrow prepare three posts|prepare three posts tomorrow)$/.test(
        scheduleInput,
      )
    )
      clocks = ['10:00', '14:00', '18:00'];
    const times = day ? clocks.map((clock) => localTime(day, clock)) : [];
    if (
      !times.length ||
      times.length > 8 ||
      new Set(clocks).size !== clocks.length ||
      times.some((time) => !time || time <= now || +time > +now + 30 * 86400000)
    )
      return { action: 'clarify', uz };
    return {
      action: 'schedule',
      uz,
      times: times as Date[],
      preparation,
      text: normalized.includes(': ')
        ? normalized.slice(normalized.indexOf(': ') + 2).trim()
        : undefined,
    };
  }
  if (
    /^(publish|delete published|enable outreach|change provider funding|change automation|nashr qil)\b/.test(
      input,
    )
  )
    return { action: 'unsupported', uz };
  if (
    /^(assign|topshiriq ber|pause task|cancel task|retry task|schedule|move schedule|plan workflow|run workflow|activate prompt|edit draft|improve prompt|rollback prompt|show workflow|start workflow|show agent|show draft|render draft|set mode|set automatic publishing|check trends|har kuni)\b/.test(
      input,
    )
  )
    return { action: 'clarify', uz };
  return { action: 'chat', uz };
}
