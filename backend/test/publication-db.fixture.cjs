// Minimal DB substitute for socket-restricted HTTP and state-machine tests.
// The same scenarios run against Prisma + PostgreSQL via test:postgres.
const { randomUUID } = require('node:crypto');

const Tables = [
  'automationPolicy',
  'publication',
  'publicationAttempt',
  'contentDraft',
  'auditLog',
  'scheduledJob',
  'approval',
  'atlasActionProposal',
  'agent',
  'conversation',
  'atlasTurn',
  'workflowTask',
  'publicationBlackout',
];
const clone = structuredClone;

function matches(row, where) {
  if (where.OR && !where.OR.some((condition) => matches(row, condition)))
    return false;
  return Object.entries(where).every(([field, wanted]) => {
    const value = row[field] ?? null;
    if (field === 'OR') return true;
    if (wanted === null || typeof wanted !== 'object') return value === wanted;
    if ('in' in wanted) return wanted.in.includes(value);
    if ('gt' in wanted) return value !== null && value > wanted.gt;
    if ('gte' in wanted) return value !== null && value >= wanted.gte;
    if ('lt' in wanted) return value !== null && value < wanted.lt;
    if ('lte' in wanted) return value !== null && value <= wanted.lte;
    throw new Error(`Unsupported fixture filter ${field}`);
  });
}

function createFixture() {
  let state = Object.fromEntries(Tables.map((table) => [table, []]));
  let tail = Promise.resolve();

  const models = (snapshot) =>
    Object.fromEntries(
      Tables.map((table) => {
        const rows = snapshot[table];

        function get(where) {
          return rows.find((row) =>
            matches(row, where.draftId_platform_targetId ?? where),
          );
        }
        function output(row, query = {}) {
          if (!row) return null;
          const result = query.select
            ? Object.fromEntries(
                Object.keys(query.select).map((key) => [key, row[key]]),
              )
            : clone(row);
          if (query.include?.attempts)
            result.attempts = snapshot.publicationAttempt
              .filter((attempt) => attempt.publicationId === row.id)
              .sort((a, b) => b.sequence - a.sequence)
              .slice(0, query.include.attempts.take)
              .map((attempt) => clone(attempt));
          return result;
        }
        function create(data) {
          const defaults =
            table === 'automationPolicy'
              ? {
                  emergencyStop: false,
                  mode: 'COPILOT',
                  autoPublish: false,
                  dailyPostLimit: 2,
                  revision: 1,
                }
              : table === 'publicationAttempt'
                ? { status: 'PENDING', retryable: false, externalId: null }
                : {};
          const row = {
            id: randomUUID(),
            createdAt: new Date(),
            ...defaults,
            ...clone(data),
          };
          rows.push(row);
          return row;
        }
        function patch(row, data) {
          for (const [field, value] of Object.entries(data)) {
            if (value === undefined) continue;
            row[field] =
              value && typeof value === 'object' && 'increment' in value
                ? row[field] + value.increment
                : clone(value);
          }
          return row;
        }
        function list(query = {}) {
          let selected = rows.filter(
            (row) => !query.where || matches(row, query.where),
          );
          if (query.orderBy) {
            const [field, order] = Object.entries(query.orderBy)[0];
            selected = selected.slice().sort((a, b) => {
              if (a[field] === b[field]) return 0;
              return (
                (a[field] > b[field] ? 1 : -1) * (order === 'desc' ? -1 : 1)
              );
            });
          }
          return selected.slice(0, query.take ?? selected.length);
        }
        return [
          table,
          {
            create: async ({ data }) => output(create(data)),
            upsert: async ({ where, create: initial, update }) =>
              output(get(where) ? patch(get(where), update) : create(initial)),
            findUnique: async (query) => output(get(query.where), query),
            findUniqueOrThrow: async (query) => {
              const row = get(query.where);
              if (!row) throw new Error(`Missing fixture record in ${table}`);
              return output(row, query);
            },
            findFirst: async (query) => output(list(query)[0], query),
            findMany: async (query) =>
              list(query).map((row) => output(row, query)),
            update: async ({ where, data }) => {
              const row = get(where);
              if (!row) throw new Error(`Missing fixture record in ${table}`);
              return output(patch(row, data));
            },
            updateMany: async ({ where, data }) => {
              const selected = rows.filter((row) => matches(row, where));
              selected.forEach((row) => patch(row, data));
              return { count: selected.length };
            },
            count: async (query) => list(query).length,
          },
        ];
      }),
    );
  const db = {};
  for (const table of Tables) {
    Object.defineProperty(db, table, { get: () => models(state)[table] });
  }
  db.$transaction = async (callback) => {
    const previous = tail;
    let release;
    tail = new Promise((resolve) => {
      release = resolve;
    });
    await previous;
    const snapshot = clone(state);
    try {
      const result = await callback({
        ...models(snapshot),
        $executeRaw: async () => 1,
        $queryRaw: async (parts, id) => {
          const sql = parts.join('?');
          if (sql.includes('"AutomationPolicy"'))
            return snapshot.automationPolicy;
          if (sql.includes('"ContentDraft"'))
            return snapshot.contentDraft
              .filter((item) => item.id === id)
              .map((item) => ({
                ...item,
                hasImage: Boolean(item.image?.length),
              }));
          throw new Error('Unexpected fixture raw query');
        },
      });
      state = snapshot;
      return result;
    } finally {
      release();
    }
  };
  return db;
}

module.exports = { createFixture };
