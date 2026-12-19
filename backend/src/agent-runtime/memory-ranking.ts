const normalizeTerm = (value: string) => value
  .normalize('NFKC')
  .toLowerCase()
  .replace(/[‘’ʻʼ`']/g, '');

const STOP_WORDS = new Set([
  'this', 'that', 'with', 'from',
  'have', 'your', 'please', 'about',
  'uchun', 'bilan', 'haqida', 'yoki',
  'kerak', 'qilib', 'qilish', 'menga',
  'bizning', 'bo‘yicha',
].map(normalizeTerm));

export function memoryTerms(text: string) {
  const normalized = normalizeTerm(text);

  return [...new Set(
    (normalized.match(/[\p{L}\p{N}]{3,}/gu) ?? [])
      .filter(word => !STOP_WORDS.has(word)),
  )];
}

export function memoryScore(
  task: string,
  memory: {
    content: string;
    kind: string;
    agentId: string | null;
    brandId: string | null;
    updatedAt: Date;
  },
  agentId: string,
  brandId: string | null,
  now = Date.now(),
) {
  const query = memoryTerms(task);
  const terms = new Set(memoryTerms(memory.content));
  const matched = query.filter(term => terms.has(term)).length;
  if (!matched) return 0;

  const relevance = matched / Math.max(query.length, 1);
  const ageDays = Math.max(
    0,
    (now - memory.updatedAt.getTime()) / 86400000,
  );
  const freshness = 1 / (1 + ageDays / 30);
  const scope =
    (memory.agentId === agentId ? 1 : 0) +
    (brandId && memory.brandId === brandId ? 1 : 0);

  return relevance * 10 + freshness + scope;
}
