import { isUUID } from 'class-validator';

export const marketActions = {
  marketNews: 'read',
  marketRank: 'read',
  marketWorkflow: 'direct',
  marketCompetitors: 'read',
  marketAudience: 'read',
  marketWhy: 'read',
  marketPrepare: 'direct',
  marketSources: 'read',
  marketAddSource: 'proposal',
  marketValidateSource: 'direct',
  marketEnableSource: 'direct',
  marketDisableSource: 'direct',
  marketSchedule: 'direct',
  marketSuggestSources: 'proposal',
  marketBrand: 'read',
  marketBrandProposal: 'proposal',
} as const;

export interface MarketIntent {
  action: keyof typeof marketActions;
  target?: string;
  text?: string;
  channel?: 'telegram' | 'instagram';
  language?: 'uz' | 'en';
  marketDays?: number;
  marketLimit?: number;
  marketRegion?: string;
  marketCategory?: 'INDUSTRY' | 'LOCAL' | 'COMPETITOR';
}

export function marketIntent(normalized: string): MarketIntent | undefined {
  const input = normalized.toLowerCase().replace(/[.!?]+$/, '');
  if (
    /^(bugungi eng muhim ai yangiliklarini top|find today'?s (?:most important )?ai news|show today's ai news)$/.test(
      input,
    )
  )
    return {
      action: 'marketNews',
      marketDays: 1,
      text: 'AI artificial intelligence',
    };
  if (
    /^(o'zbekistondagi muhim texnologiya yangiliklarini kuzat|monitor uzbekistan tech news)$/.test(
      input,
    )
  )
    return { action: 'marketSchedule', marketRegion: 'UZ', text: '09:00' };
  if (
    /^(show uzbekistan opportunities|o'zbekiston imkoniyatlarini ko'rsat)$/.test(
      input,
    )
  )
    return { action: 'marketRank', marketRegion: 'UZ', marketDays: 14 };
  if (
    /^(takroriy va bachkana trendlarni chiqarib tashla|filter duplicate and low-value trends)$/.test(
      input,
    )
  )
    return { action: 'marketRank' };
  if (/^(show research sources|tadqiqot manbalarini ko'rsat)$/.test(input))
    return { action: 'marketSources' };
  const ranked =
    normalized.match(
      /^(?:find (?:five|\d+) (?:good )?topics for |market intelligence for |(?:daily|weekly) opportunities for )([^:]+)(?::\s*(.+))?$/i,
    ) ??
    normalized.match(/^(.+?) uchun (?:beshta|\d+ ta) yaxshi mavzu top[.!]?$/i);
  if (ranked)
    return {
      action: 'marketWorkflow',
      target: ranked[1].trim(),
      text: ranked[2]?.trim(),
      marketDays: input.startsWith('daily opportunities') ? 1 : 7,
      marketLimit: Math.max(
        1,
        Math.min(8, Number(input.match(/\b\d+\b/)?.[0] ?? '5')),
      ),
    };
  const competitor = normalized.match(
    /^(?:analyze competitors|raqobatchilarimizni tahlil qil)(?: (?:for )?(.+))?$/i,
  );
  if (competitor)
    return { action: 'marketCompetitors', target: competitor[1]?.trim() };
  const audience = normalized.match(
    /^(?:audience insights(?: for)?|auditoriya tahlili) (.+)$/i,
  );
  if (audience)
    return {
      action: 'marketAudience',
      target: audience[1].trim(),
      marketDays: 7,
    };
  if (
    /^(bu haftada auditoriyamiz nimaga qiziqdi|what interested our audience this week)$/.test(
      input,
    )
  )
    return { action: 'marketAudience', marketDays: 7 };
  const preparation =
    input.match(
      /^prepare content for opportunity (\S+) on (telegram|instagram) in (uzbek|english)$/,
    ) ??
    input.match(
      /^imkoniyat (\S+) uchun (telegram|instagram) kontentini (o'zbekcha|inglizcha) tayyorla$/,
    );
  if (preparation && isUUID(preparation[1])) {
    return {
      action: 'marketPrepare',
      target: preparation[1],
      channel: preparation[2] === 'telegram' ? 'telegram' : 'instagram',
      language: ['uzbek', "o'zbekcha"].includes(preparation[3]) ? 'uz' : 'en',
    };
  }
  if (/^(prepare content for opportunity\b|imkoniyat\b.*tayyorla$)/.test(input))
    return { action: 'marketPrepare' };
  const why = input.match(
    /^(?:explain opportunity|why did you recommend|nega tavsiya qilding)\s+([^\s]+)$/,
  );
  if (why && isUUID(why[1])) return { action: 'marketWhy', target: why[1] };
  if (/^nega shu mavzuni tavsiya qilding$/.test(input))
    return { action: 'marketWhy' };
  const source =
    normalized.match(
      /^(?:add (research|competitor|local) source|manba qo'sh)\s+(https:\/\/\S+)(?:\s+as\s+(rss|page|github))?$/i,
    ) ??
    normalized.match(
      /^(?:shu manbani research ro'yxatiga qo'sh)\s+()(https:\/\/\S+)$/i,
    );
  if (source)
    return {
      action: 'marketAddSource',
      target: source[2],
      text: source[3]?.toLowerCase(),
      marketCategory:
        source[1]?.toLowerCase() === 'competitor'
          ? 'COMPETITOR'
          : source[1]?.toLowerCase() === 'local'
            ? 'LOCAL'
            : 'INDUSTRY',
    };
  if (
    /^(shu manbani research ro'yxatiga qo'sh|add research source)$/.test(input)
  )
    return { action: 'marketAddSource' };
  const manage = input.match(/^(validate|enable|disable) source (\S+)$/);
  if (manage && isUUID(manage[2])) {
    const action =
      manage[1] === 'validate'
        ? 'marketValidateSource'
        : manage[1] === 'enable'
          ? 'marketEnableSource'
          : 'marketDisableSource';
    return { action, target: manage[2] };
  }
  const schedule = input.match(
    /^schedule source (\S+) daily at (\d{2}:\d{2})$/,
  );
  if (schedule && isUUID(schedule[1]))
    return { action: 'marketSchedule', target: schedule[1], text: schedule[2] };
  const suggest = normalized.match(
    /^(?:suggest sources for|manbalarni taklif qil) ([^:]+)(?::\s*(.+))?$/i,
  );
  if (suggest)
    return {
      action: 'marketSuggestSources',
      target: suggest[1].trim(),
      text: suggest[2]?.trim(),
    };
  const brand = normalized.match(
    /^(show brand dna|improve brand dna|brend sozlamalarini ko'rsat|brendni yaxshila) (.+)$/i,
  );
  if (brand)
    return {
      action: /^(improve|brendni)/i.test(brand[1])
        ? 'marketBrandProposal'
        : 'marketBrand',
      target: brand[2].trim(),
    };
}
