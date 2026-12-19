import type { AtlasCommand, AtlasPlan, AtlasStreamEvent } from './atlasApi';

const DEMO_BRAND_ID = 'demo-brand-techtunez';
const TODAY_ISO = new Date().toISOString().slice(0, 10);

function demoDate(hour: number, minute = 0, dayOffset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

function makeDemoSvgBlob(title: string, badge: string): Blob {
  const safeTitle = title.replace(/[<>&"]/g, '').slice(0, 48);
  const safeBadge = badge.replace(/[<>&"]/g, '').slice(0, 24);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1350" viewBox="0 0 1080 1350">
    <defs>
      <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
        <stop offset="0%" stop-color="#091124"/>
        <stop offset="55%" stop-color="#0f1d38"/>
        <stop offset="100%" stop-color="#06283d"/>
      </linearGradient>
      <linearGradient id="accent" x1="0" y1="0" x2="1" y2="0">
        <stop offset="0%" stop-color="#06b6d4"/>
        <stop offset="100%" stop-color="#8b5cf6"/>
      </linearGradient>
    </defs>
    <rect width="1080" height="1350" fill="url(#bg)"/>
    <circle cx="880" cy="240" r="260" fill="#06b6d4" opacity="0.14"/>
    <circle cx="180" cy="1080" r="240" fill="#8b5cf6" opacity="0.14"/>
    <rect x="72" y="84" width="230" height="52" rx="26" fill="rgba(6,182,212,0.18)" stroke="#06b6d4" stroke-width="2"/>
    <text x="187" y="118" text-anchor="middle" fill="#e0f2fe" font-family="Inter,sans-serif" font-size="24" font-weight="700">@tech_tunez</text>
    <rect x="72" y="920" width="936" height="340" rx="28" fill="rgba(5,8,18,0.82)" stroke="rgba(148,163,184,0.22)" stroke-width="2"/>
    <rect x="116" y="966" width="120" height="8" rx="4" fill="url(#accent)"/>
    <text x="116" y="1028" fill="#22d3ee" font-family="Inter,sans-serif" font-size="26" font-weight="700">${safeBadge}</text>
    <text x="116" y="1102" fill="#f8fafc" font-family="Inter,sans-serif" font-size="44" font-weight="800">${safeTitle}</text>
    <text x="116" y="1196" fill="#94a3b8" font-family="Inter,sans-serif" font-size="24">AI Social OS · Real-Media-First + Pro-Edit Demo</text>
  </svg>`;
  return new Blob([svg], { type: 'image/svg+xml' });
}

const demoBrand = {
  id: DEMO_BRAND_ID,
  revision: 4,
  name: 'TechTunez',
  slug: 'tech_tunez',
  audience: 'Texnologiya, sun’iy intellekt va kundalik smart gadjetlarga qiziquvchi auditoriya',
  tone: 'Zamonaviy, aniq, foydali va samimiy',
  language: 'uz',
  keywords: ['AI', 'smartfon', 'Wi-Fi', 'texnologiya', 'avtomatlashtirish', 'gadjetlar'],
  rules: 'Har bir post amaliy foyda bersin, clickbait va uydirma faktlarsiz yozilsin.',
  telegramHandle: '@tech_tunez',
  instagramHandle: '@tech_tunez',
  brandDna: {
    niche: 'Everyday Tech & AI',
    watermarkHandle: '@tech_tunez',
    visualMood: 'Dark editorial 35mm documentary + neon cyan accents',
  },
};

const demoAgents = [
  { id: 'agent-atlas', catalogKey: 'atlas', name: 'Atlas Director', role: 'AI boshqaruvchi', department: 'Executive', status: 'ACTIVE', model: 'AUTO', modelId: 'gemini-2.5-flash', revision: 3, systemPrompt: 'Barcha agentlar, kontent strategiyasi va jadvalni muvofiqlashtir.', lastRunAt: demoDate(9, 45), completed: 148, avgDurationMs: 1840, operation: 'running', currentTask: 'Bugungi Telegram va Instagram rejasini boshqarmoqda' },
  { id: 'agent-strategist', catalogKey: 'strategist', name: 'Strategist AI', role: 'Kontent strateg', department: 'Strategy', status: 'ACTIVE', model: 'GEMINI', modelId: 'gemini-2.5-flash', revision: 2, systemPrompt: 'Haftalik kontent ruknlari va o‘sish strategiyasini tuz.', lastRunAt: demoDate(9, 10), completed: 92, avgDurationMs: 2210, operation: 'idle', currentTask: 'Haftalik trend ruknlarini yangiladi' },
  { id: 'agent-researcher', catalogKey: 'researcher', name: 'Trend Researcher', role: 'Tadqiqotchi', department: 'Research', status: 'ACTIVE', model: 'GEMINI', modelId: 'gemini-2.5-flash', revision: 2, systemPrompt: 'Texnologiya yangiliklari va ishonchli manbalarni to‘pla.', lastRunAt: demoDate(10, 5), completed: 214, avgDurationMs: 2650, operation: 'running', currentTask: 'Yangi AI va smartfon trendlarini skanerlamoqda' },
  { id: 'agent-copywriter', catalogKey: 'copywriter', name: 'Copywriter AI', role: 'Kopirayter', department: 'Editorial', status: 'ACTIVE', model: 'GPT', modelId: 'gpt-4.1-mini', revision: 4, systemPrompt: 'O‘zbek va ingliz tillarida qisqa, kuchli hookli postlar yoz.', lastRunAt: demoDate(12, 30), completed: 176, avgDurationMs: 1920, operation: 'running', currentTask: '20:00 Telegram posti matnini sayqallamoqda' },
  { id: 'agent-designer', catalogKey: 'designer', name: 'Creative Designer', role: 'Vizual dizayner', department: 'Creative', status: 'ACTIVE', model: 'AUTO', modelId: 'flux-1-schnell', revision: 2, systemPrompt: 'Real-Media-First va 35mm editorial uslubda vizual tayyorla.', lastRunAt: demoDate(12, 35), completed: 163, avgDurationMs: 3100, operation: 'idle', currentTask: 'Pro-Edit 4:5 kadrlarni tayyorladi' },
  { id: 'agent-video', catalogKey: 'video-producer', name: 'Reels Producer', role: 'Video montajchi', department: 'Video', status: 'ACTIVE', model: 'GEMINI', modelId: 'gemini-2.5-flash', revision: 3, systemPrompt: '9:16 1080x1920 FFmpeg Auto-Reel va sinxron subtitrlar yig‘.', lastRunAt: demoDate(10, 0), completed: 64, avgDurationMs: 14200, operation: 'idle', currentTask: '10:00 Instagram Auto-Reel muvaffaqiyatli render qilindi' },
  { id: 'agent-publisher', catalogKey: 'publisher', name: 'Publisher Bot', role: 'Nashr operatori', department: 'Publishing', status: 'ACTIVE', model: 'AUTO', modelId: null, revision: 1, systemPrompt: 'Telegram sendPhoto va Instagram Zernio nashrlarini 1-ga-1 tasdiqla.', lastRunAt: demoDate(14, 0), completed: 318, avgDurationMs: 890, operation: 'idle', currentTask: '14:00 Telegram posti message_id #4821 bilan tasdiqlandi' },
  { id: 'agent-community', catalogKey: 'community-manager', name: 'Community Manager', role: 'Izohlar va Business Bot', department: 'Community', status: 'ACTIVE', model: 'GEMINI', modelId: 'gemini-2.5-flash', revision: 5, systemPrompt: 'Telegram Business chatlari va kanal izohlariga samimiy javob ber.', lastRunAt: demoDate(14, 20), completed: 412, avgDurationMs: 1120, operation: 'running', currentTask: 'Telegram Business chatlariga real vaqtda javob bermoqda' },
  { id: 'agent-analyst', catalogKey: 'analyst', name: 'Growth Analyst', role: 'O‘sish tahlilchisi', department: 'Analytics', status: 'ACTIVE', model: 'GEMINI', modelId: 'gemini-2.5-flash', revision: 2, systemPrompt: 'Telegram va Instagram o‘sish metrikalarini tahlil qil.', lastRunAt: demoDate(11, 0), completed: 87, avgDurationMs: 1750, operation: 'idle', currentTask: 'Haftalik KPI hisobotini yangiladi' },
];

const demoDrafts = [
  {
    id: 'demo-draft-1',
    topic: 'Smartfon batareyasini 2 barobar uzoq saqlaydigan 3 ta sozlama',
    brand: 'TechTunez',
    platform: 'telegram',
    format: 'portrait',
    text: '<b>Smartfon batareyangiz tez tugayaptimi?</b>\n\nKo‘pchilik bilmaydigan 3 ta oddiy sozlama:\n1. Orqa fondagi keraksiz ilovalarni cheklang\n2. 80% gacha optimallashtirilgan quvvatlashni yoqing\n3. 5G barqaror bo‘lmagan hududda 4G/LTE rejimiga o‘ting\n\n📲 @tech_tunez',
    revision: 3,
    status: 'PUBLISHED',
    automaticHold: false,
    activeImageId: 'demo-asset-1',
    publishingTextOnly: false,
    publishingTaskId: null,
    recommendedMedia: 'photo',
    sourceUrls: ['https://t.me/tech_tunez'],
    createdAt: demoDate(9, 20),
    updatedAt: demoDate(10, 30),
  },
  {
    id: 'demo-draft-2',
    topic: 'Wi-Fi tezligini bepul oshirishning 3 ta amaliy usuli',
    brand: 'TechTunez',
    platform: 'telegram',
    format: 'portrait',
    text: '<b>Uydagi Wi-Fi sekin ishlayaptimi?</b>\n\nRouteringizni almashtirish shart emas:\n• Routerni uy markaziga va balandroq joyga qo‘ying\n• 5 GHz diapazonini yoqing\n• DNS ni Cloudflare (1.1.1.1) ga o‘tkazing\n\n📲 @tech_tunez',
    revision: 2,
    status: 'PUBLISHED',
    automaticHold: false,
    activeImageId: 'demo-asset-2',
    publishingTextOnly: false,
    publishingTaskId: null,
    recommendedMedia: 'photo',
    sourceUrls: [],
    createdAt: demoDate(12, 10),
    updatedAt: demoDate(14, 0),
  },
  {
    id: 'demo-draft-3',
    topic: 'Kundalik ishda vaqtni tejaydigan 5 ta bepul AI vosita (2026)',
    brand: 'TechTunez',
    platform: 'telegram',
    format: 'portrait',
    text: '<b>2026-yilda har kuni qo‘l keladigan 5 ta AI vosita</b>\n\nMatn, taqdimot, tarjima va rejalashtirishni bir necha soniyada bajarish mumkin. Qaysi birini ko‘proq ishlatasiz — izohlarda yozib qoldiring!\n\n📲 @tech_tunez',
    revision: 1,
    status: 'DRAFT',
    automaticHold: false,
    activeImageId: 'demo-asset-3',
    publishingTextOnly: false,
    publishingTaskId: null,
    recommendedMedia: 'photo',
    sourceUrls: [],
    createdAt: demoDate(13, 45),
    updatedAt: demoDate(13, 50),
  },
  {
    id: 'demo-draft-4',
    topic: '3 Hidden Smartphone Tricks You Should Turn On Today',
    brand: 'TechTunez',
    platform: 'instagram',
    format: 'reels',
    text: 'Stop letting default phone settings slow you down! Try these 3 quick fixes today and follow @tech_tunez for daily smart tech tips. #techtips #smartphone #ai',
    revision: 2,
    status: 'PUBLISHED',
    automaticHold: false,
    activeImageId: 'demo-asset-4',
    publishingTextOnly: false,
    publishingTaskId: 'demo-reel-task-1',
    recommendedMedia: 'reels',
    sourceUrls: [],
    createdAt: demoDate(9, 40),
    updatedAt: demoDate(10, 0),
  },
];

function buildDemoAtlasReply(message: string): AtlasPlan {
  const lower = message.toLowerCase();
  if (lower.includes('reel') || lower.includes('video') || lower.includes('instagram')) {
    return {
      reply: 'Bugungi 10:00 Instagram Auto-Reel muvaffaqiyatli tayyorlandi va joylandi (9:16 1080×1920, Pixabay HD + Neural TTS + sinxron subtitrlar). Yangi mavzu uchun Studiya → Auto-Reel bo‘limidan 1 klikda preview yaratishingiz mumkin.',
      steps: [
        '10:00 Instagram Auto-Reel holati tekshirildi (✅ Joylandi)',
        'Oxirgi 14 kunlik mavzular takrorlanmasligi tasdiqlandi',
        'Navbatdagi rukn: Privacy & Cybersecurity tips tanlandi',
      ],
      provider: 'gemini',
      model: 'gemini-2.5-flash (Demo)',
    };
  }
  if (lower.includes('telegram') || lower.includes('post') || lower.includes('jadval') || lower.includes('reja')) {
    return {
      reply: 'Bugungi Telegram jadvali bo‘yicha 10:30 va 14:00 postlari Real-Media-First + Pro-Edit rasmi bilan muvaffaqiyatli joylandi. 20:00 sloti uchun yangi AI vositalar posti tayyor holatda turibdi.',
      steps: [
        '10:30 Telegram posti — ✅ Joylandi (sendPhoto, msg_id #4819)',
        '14:00 Telegram posti — ✅ Joylandi (sendPhoto, msg_id #4821)',
        '20:00 Telegram posti — ⏳ Kutilmoqda (rasm tayyor)',
      ],
      provider: 'gemini',
      model: 'gemini-2.5-flash (Demo)',
    };
  }
  return {
    reply: `Jonli Demo rejimida Atlas buyrug‘ingizni qabul qildi: "${message.slice(0, 120)}". Barcha 9 ta agent faol, @tech_tunez Telegram va Instagram kanallari ulangan, bugungi jadval barqaror ishlamoqda.`,
    steps: [
      'Faol brend profili (@tech_tunez) yuklandi',
      '9 ta agent va bugungi slotlar sinxronizatsiya qilindi',
      'Tavsiya: Chap menyudan Taqvim, Studiya, Virtual ofis yoki Tahlil bo‘limlarini ko‘rib chiqing',
    ],
    provider: 'gemini',
    model: 'gemini-2.5-flash (Demo)',
  };
}

export async function streamDemoAtlasPlan(
  command: AtlasCommand,
  onEvent: (event: AtlasStreamEvent) => void,
): Promise<AtlasPlan> {
  onEvent({ type: 'thinking', message: 'Atlas (Demo) vazifani tahlil qilmoqda...' });
  await new Promise((r) => setTimeout(r, 260));
  onEvent({ type: 'tool_call', tool: 'inspect_workspace', label: 'Bugungi jadval va agentlarni tekshirish', step: 1 });
  await new Promise((r) => setTimeout(r, 280));
  onEvent({ type: 'tool_result', tool: 'inspect_workspace', ok: true, summary: '9 ta agent faol · 3 ta nashr tasdiqlangan' });
  const plan = buildDemoAtlasReply(command.message);
  onEvent({ type: 'delta', text: plan.reply });
  await new Promise((r) => setTimeout(r, 140));
  onEvent({ type: 'done', result: plan });
  return plan;
}

export async function handleDemoApiRequest<T>(
  path: string,
  method: 'GET' | 'POST' | 'PATCH' | 'DELETE' = 'GET',
  body?: unknown,
  responseType: 'json' | 'blob' = 'json',
): Promise<T> {
  const [pathname] = path.split('?');

  if (responseType === 'blob' || pathname.endsWith('/image')) {
    const matched = demoDrafts.find((d) => pathname.includes(d.id));
    return makeDemoSvgBlob(matched?.topic ?? 'AI Social OS Demo Visual', matched?.platform?.toUpperCase() ?? 'PRO-EDIT') as unknown as T;
  }

  // Setup & Brand
  if (pathname === '/api/setup' || pathname === '/api/setup/schedules') {
    return {
      completed: true,
      paused: false,
      revision: 4,
      brands: [demoBrand],
      researchIntervalHours: 6,
      publishTimes: ['10:30', '14:00', '20:00'],
      channels: ['telegram', 'instagram'],
      schedules: [
        { platform: 'telegram', times: ['10:30', '14:00', '20:00'] },
        { platform: 'instagram', times: ['10:00'] },
      ],
      timezone: 'Asia/Tashkent',
      autoRender: true,
      dailyPostLimit: 10,
    } as T;
  }
  if (pathname === '/api/editorial/brands') {
    return [demoBrand] as T;
  }
  if (pathname.startsWith('/api/editorial/brands/')) {
    return demoBrand as T;
  }

  // Atlas & Office Overview
  if (pathname === '/api/atlas/office' || pathname === '/api/office/overview') {
    return {
      paused: false,
      mode: 'AUTONOMOUS',
      emergencyStop: false,
      brand: demoBrand,
      agents: demoAgents,
      activeRuns: 3,
      publishedToday: 3,
      queuedDrafts: 1,
      recentActivity: [
        { id: 'act-1', time: demoDate(14, 0), title: 'Telegram 14:00 posti joylandi', detail: 'Wi-Fi tezligini bepul oshirish (sendPhoto · msg_id #4821)', status: 'completed' },
        { id: 'act-2', time: demoDate(10, 30), title: 'Telegram 10:30 posti joylandi', detail: 'Smartfon batareyasi sozlamalari (sendPhoto · msg_id #4819)', status: 'completed' },
        { id: 'act-3', time: demoDate(10, 0), title: 'Instagram 10:00 Auto-Reel joylandi', detail: '9:16 1080×1920 · Pixabay HD + Neural TTS', status: 'completed' },
      ],
    } as T;
  }
  if (pathname === '/api/atlas/planner') {
    return {
      timezone: 'Asia/Tashkent',
      schedulerEnabled: true,
      tasks: [
        {
          id: `${DEMO_BRAND_ID}:instagram:${TODAY_ISO}:10:00`,
          title: '3 Hidden Smartphone Tricks (Auto-Reel)',
          platform: 'instagram',
          scheduledAt: demoDate(10, 0),
          status: 'completed',
          kind: 'slot',
          agent: 'Reels Producer',
          draftId: 'demo-draft-4',
          mediaStatus: 'ready',
        },
        {
          id: `${DEMO_BRAND_ID}:telegram:${TODAY_ISO}:10:30`,
          title: 'Smartfon batareyasini 2 barobar uzoq saqlaydigan 3 ta sozlama',
          platform: 'telegram',
          scheduledAt: demoDate(10, 30),
          status: 'completed',
          kind: 'slot',
          agent: 'Publisher Bot',
          draftId: 'demo-draft-1',
          mediaStatus: 'ready',
        },
        {
          id: `${DEMO_BRAND_ID}:telegram:${TODAY_ISO}:14:00`,
          title: 'Wi-Fi tezligini bepul oshirishning 3 ta amaliy usuli',
          platform: 'telegram',
          scheduledAt: demoDate(14, 0),
          status: 'completed',
          kind: 'slot',
          agent: 'Publisher Bot',
          draftId: 'demo-draft-2',
          mediaStatus: 'ready',
        },
        {
          id: `${DEMO_BRAND_ID}:telegram:${TODAY_ISO}:20:00`,
          title: 'Kundalik ishda vaqtni tejaydigan 5 ta bepul AI vosita (2026)',
          platform: 'telegram',
          scheduledAt: demoDate(20, 0),
          status: 'scheduled',
          kind: 'slot',
          agent: 'Copywriter AI',
          draftId: 'demo-draft-3',
          mediaStatus: 'ready',
        },
      ],
    } as T;
  }
  if (pathname === '/api/atlas/inbox') {
    return {
      items: [
        {
          id: 'inbox-1',
          kind: 'info',
          priority: 'medium',
          title: 'Bugungi Instagram Auto-Reel joylandi',
          message: '10:00 Avto-Reel muvaffaqiyatli render qilindi va @tech_tunez profiliga joylandi.',
          origin: 'Reels Producer',
          createdAt: demoDate(10, 1),
          resolved: false,
        },
        {
          id: 'inbox-2',
          kind: 'info',
          priority: 'low',
          title: 'Telegram Business Bot faol',
          message: 'Oxirgi 24 soatda 14 ta foydalanuvchi xabariga avtomatik javob berildi.',
          origin: 'Community Manager',
          createdAt: demoDate(13, 15),
          resolved: false,
        },
      ],
      publications: [
        { id: 'pub-1', draftId: 'demo-draft-1', platform: 'telegram', status: 'PUBLISHED', externalId: '4819', publishedAt: demoDate(10, 30), topic: demoDrafts[0].topic },
        { id: 'pub-2', draftId: 'demo-draft-2', platform: 'telegram', status: 'PUBLISHED', externalId: '4821', publishedAt: demoDate(14, 0), topic: demoDrafts[1].topic },
        { id: 'pub-3', draftId: 'demo-draft-4', platform: 'instagram', status: 'PUBLISHED', externalId: 'ig-reel-99', publishedAt: demoDate(10, 0), topic: demoDrafts[3].topic },
      ],
    } as T;
  }
  if (pathname === '/api/atlas/plan' && method === 'POST') {
    const cmd = (body ?? {}) as Partial<AtlasCommand>;
    return buildDemoAtlasReply(cmd.message ?? 'Salom Atlas') as T;
  }
  if (pathname.startsWith('/api/atlas/conversations/')) {
    return {
      conversationId: 'demo-conv',
      turns: [
        {
          requestId: 'demo-req-1',
          message: 'Bugungi ishlar holati qanday?',
          reply: 'Assalomu alaykum! Bugun 10:00 Instagram Auto-Reel hamda 10:30 va 14:00 Telegram rasmli postlari muvaffaqiyatli joylandi. 20:00 Telegram posti tayyor turibdi. Qaysi bo‘limni tekshiramiz?',
          provider: 'gemini',
          model: 'gemini-2.5-flash (Demo)',
          status: 'COMPLETED',
          createdAt: demoDate(14, 5),
        },
      ],
    } as T;
  }

  // Agents
  if (pathname === '/api/agents') {
    return demoAgents as T;
  }
  if (pathname.startsWith('/api/agents/')) {
    const id = decodeURIComponent(pathname.split('/')[3] ?? '');
    if (pathname.endsWith('/history')) return [] as T;
    const found = demoAgents.find((a) => a.id === id || a.catalogKey === id) ?? demoAgents[0];
    return found as T;
  }

  // Content drafts & assets
  if (pathname === '/api/content/drafts') {
    return demoDrafts as T;
  }
  if (pathname.startsWith('/api/content/drafts/')) {
    const parts = pathname.split('/');
    const draftId = decodeURIComponent(parts[4] ?? '');
    const draft = demoDrafts.find((d) => d.id === draftId) ?? demoDrafts[0];
    if (pathname.endsWith('/assets')) {
      return {
        draftId: draft.id,
        activeImageId: draft.activeImageId,
        assets: [
          {
            id: draft.activeImageId ?? 'demo-asset-1',
            draftId: draft.id,
            provider: 'real_media_pro_edit',
            style: 'clean',
            createdAt: draft.createdAt,
            active: true,
          },
        ],
      } as T;
    }
    return draft as T;
  }

  // Publishing & Channels
  if (pathname === '/api/publishing/telegram/status') {
    return {
      platform: 'telegram',
      configured: true,
      connected: true,
      canPublish: true,
      channelId: '-1002145678901',
      channelUsername: 'tech_tunez',
      bot: 'social_aios_bot',
      linkedDiscussion: '-1002145678902',
    } as T;
  }
  if (pathname === '/api/publishing/instagram/status') {
    return {
      platform: 'instagram',
      configured: true,
      connected: true,
      canPublish: true,
      accountId: 'ig-techtunez-demo',
      username: 'tech_tunez',
    } as T;
  }
  if (pathname === '/api/publishing/policy') {
    return {
      mode: 'AUTONOMOUS',
      emergencyStop: false,
      officePaused: false,
      autoPublish: true,
      revision: 4,
      dailyPostLimit: 10,
    } as T;
  }
  if (pathname === '/api/system/capabilities' || pathname === '/api/health') {
    return {
      status: 'ok',
      schedulerEnabled: true,
      telegramEnabled: true,
      instagramEnabled: true,
      autonomousEnabled: true,
      ffmpeg: true,
      ffprobe: true,
      tts: true,
    } as T;
  }

  // Video & Reels Studio
  if (pathname === '/api/video/daily-reel-idea') {
    return {
      topic: '3 Hidden Wi-Fi & Smartphone Speed Fixes You Can Do in 30 Seconds',
      hook: 'Your Wi-Fi isn’t slow — one default setting is throttling your phone right now.',
      recommendedDurationSec: 55,
      recommendedClipCount: 10,
      editMode: 'informative_en',
      category: 'Wi-Fi & Home Tech',
    } as T;
  }
  if (pathname === '/api/video/reels/daily-settings') {
    return {
      autoPublishPixabayReel: true,
      autoReelLanguage: 'en',
      autoReelEditMode: 'informative_en',
      autoReelVoiceId: 'voice-charlie',
      scheduleTime: '10:00',
      timezone: 'Asia/Tashkent',
      publishedToday: true,
      lastPermalink: 'https://www.instagram.com/tech_tunez/',
    } as T;
  }
  if (pathname === '/api/video/voices') {
    return [
      { voice_id: 'voice-charlie', name: 'Charlie (Energetic Tech Creator)', labels: { accent: 'american', age: 'young' }, preview_url: '' },
      { voice_id: 'voice-adam', name: 'Adam (Deep Narrator)', labels: { accent: 'american', age: 'middle_aged' }, preview_url: '' },
      { voice_id: 'edge-andrew', name: 'Edge Andrew Neural (Free)', labels: { accent: 'american', age: 'young' }, preview_url: '' },
    ] as T;
  }
  if (pathname === '/api/video/music-library') {
    return [
      { filename: 'demo-track-1.mp3', title: 'Cyber Pulse (Trend Beat)' },
      { filename: 'demo-track-2.mp3', title: 'Dark Tech Ambient' },
    ] as T;
  }
  if (pathname === '/api/video/host-clips') {
    return [
      { id: 'host-hook-1', filename: 'hook-intro.mp4', role: 'hook', stylize: 'none', createdAt: demoDate(9, 0, -2) },
      { id: 'host-outro-1', filename: 'outro-cta.mp4', role: 'outro', stylize: 'none', createdAt: demoDate(9, 5, -2) },
    ] as T;
  }
  if (pathname === '/api/video/reels/auto-pixabay' && method === 'POST') {
    return {
      ok: true,
      demo: true,
      message: 'Demo rejimida FFmpeg server renderi o‘rniga tayyor 9:16 Auto-Reel maketi ko‘rsatilmoqda.',
      topic: '3 Hidden Wi-Fi & Smartphone Speed Fixes',
      durationSec: 52,
      editMode: 'informative_en',
    } as T;
  }

  // Growth & Intelligence
  if (pathname === '/api/intelligence/growth/report') {
    const series = Array.from({ length: 14 }, (_, i) => {
      const d = new Date();
      d.setDate(d.getDate() - (13 - i));
      return {
        date: d.toISOString().slice(0, 10),
        followers: 1240 + i * 38,
        views: 4200 + i * 410,
        engagementRate: Number((5.2 + (i % 4) * 0.4).toFixed(1)),
      };
    });
    return {
      period: 14,
      brandId: DEMO_BRAND_ID,
      summary: {
        totalFollowers: 1734,
        followerDelta: 494,
        totalViews: 84200,
        avgEngagementRate: 6.1,
        publishedCount: 38,
      },
      series,
      topPosts: demoDrafts.slice(0, 3).map((d, idx) => ({
        id: d.id,
        title: d.topic,
        platform: d.platform,
        views: 9400 - idx * 1850,
        reactions: 420 - idx * 75,
        shares: 138 - idx * 24,
        publishedAt: d.updatedAt,
      })),
      experiments: [
        { id: 'exp-1', title: '9:16 Moving Video Auto-Reels vs Static Cards', status: 'WINNING', lift: '+64% retention', summary: 'Full-screen 3s cuts with neural voiceover doubled average watch time.' },
        { id: 'exp-2', title: 'Real-Media-First + Sharp Pro-Edit on Telegram', status: 'ACTIVE', lift: '+31% CTR', summary: 'Editorial 4:5 photos outperform generic cards on forward rate.' },
      ],
      strategyHistory: [
        { id: 'strat-1', createdAt: demoDate(9, 0, -1), summary: 'Shifted daily Instagram Auto-Reel slot to 10:00 Asia/Tashkent with 14-day theme rotation.' },
      ],
    } as T;
  }
  if (pathname.startsWith('/api/intelligence/community/')) {
    return {
      brandId: DEMO_BRAND_ID,
      totalQuestions: 28,
      topTopics: [
        { topic: 'Smartfon batareyasi va quvvatlash', count: 9 },
        { topic: 'Bepul AI vositalar', count: 11 },
        { topic: 'Wi-Fi tezligini oshirish', count: 8 },
      ],
      recentSignals: [
        { id: 'sig-1', platform: 'telegram', text: 'Qaysi bepul AI video montaj uchun qulay?', createdAt: demoDate(11, 20) },
      ],
    } as T;
  }
  if (pathname === '/api/growth/sync/status') {
    return { lastSyncAt: demoDate(13, 0), syncing: false, status: 'OK' } as T;
  }
  if (pathname === '/api/research/sources') {
    return [
      { id: 'src-1', name: 'The Verge Tech RSS', url: 'https://www.theverge.com/rss/index.xml', enabled: true, status: 'ACTIVE' },
      { id: 'src-2', name: 'TechCrunch AI', url: 'https://techcrunch.com/category/artificial-intelligence/feed/', enabled: true, status: 'ACTIVE' },
    ] as T;
  }

  // Community & Providers
  if (pathname === '/api/community/telegram') {
    return {
      config: { id: 'owner', enabled: true, privateDM: true, secretaryMode: true, businessConnectionId: 'demo-bc-1', businessCanReply: true, brandId: DEMO_BRAND_ID },
      brands: [{ id: DEMO_BRAND_ID, name: 'TechTunez' }],
      messages: [
        { id: 'cm-1', scope: 'business', text: 'Salom, hamkorlik bo‘yicha gaplashsak bo‘ladimi?', reply: 'AI yordamchi: Xabaringizni oldim, tez orada javob beramiz!', status: 'SENT', createdAt: demoDate(13, 30) },
      ],
      busy: false,
      lastPollAt: demoDate(14, 25),
      lastError: null,
    } as T;
  }
  if (pathname === '/api/community/instagram') {
    return { enabled: true, brandId: DEMO_BRAND_ID, messages: [] } as T;
  }
  if (pathname.startsWith('/api/providers/')) {
    return { connected: true, provider: 'gemini', profiles: [], models: [{ id: 'gemini-2.5-flash', label: 'Gemini 2.5 Flash' }] } as T;
  }

  // Safe generic fallback for any other endpoint in demo mode
  return { ok: true, demo: true } as T;
}
