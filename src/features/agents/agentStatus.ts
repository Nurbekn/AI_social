import type { OfficeActivity } from '../../services/officeApi';

const labels: Record<string, string> = {
  running: 'Ishlamoqda',
  reviewing: 'Tekshirmoqda',
  idle: 'Bo‘sh',
  inactive: 'Faol emas',
  queued: 'Navbatda',
  deferred: 'AI limitini kutmoqda',
  paused: 'Pauzada',
  blocked: 'E’tibor kerak',
  failed: 'Xatolik',
  completed: 'Yakunlangan',
  cancelled: 'Bekor qilingan',
  waiting_approval: 'Tasdiqlash kutilmoqda',
  waiting_dependency: 'Boshqa vazifani kutmoqda',
};

const TEST_GHOST_RE = /^(Test Copywriter|Approval Test)\s+\d+/i;
const STALE_ERROR_MS = 2 * 60 * 60 * 1000;

export function isTestGhostAgent(name: string): boolean {
  return TEST_GHOST_RE.test(name.trim());
}

/**
 * Treat transient failed/blocked states older than 2 hours as 'idle' (Bo‘sh)
 * so agents don't stay permanently stuck with red error badges.
 */
export function effectiveOperation(agent: OfficeActivity): string {
  const op = agent.operation.toLowerCase();
  if (op === 'failed' || op === 'blocked') {
    const stamp = agent.lastActivity;
    if (!stamp || !Number.isFinite(Date.parse(stamp))) return 'idle';
    if (Date.now() - Date.parse(stamp) > STALE_ERROR_MS) return 'idle';
  }
  return agent.operation;
}

export function agentStatusLabel(status: string): string {
  return labels[status.toLowerCase()] ?? status;
}

export type RoleTone = 'violet' | 'cyan' | 'emerald' | 'amber' | 'pink';

export interface RoleAccent {
  tone: RoleTone;
  color: string;
  roleLabel: string;
}

export function agentRoleAccent(agent: { catalogKey?: string | null; name: string }): RoleAccent {
  const key = `${agent.catalogKey ?? ''} ${agent.name}`.toLowerCase();
  if (key.includes('atlas') || key.includes('director') || key.includes('chief')) {
    return { tone: 'violet', color: '#a78bfa', roleLabel: 'AI Direktor' };
  }
  if (key.includes('research') || key.includes('trend') || key.includes('market') || key.includes('analyst')) {
    return { tone: 'cyan', color: '#38bdf8', roleLabel: 'Tadqiqot & Trend' };
  }
  if (key.includes('copy') || key.includes('content') || key.includes('editorial') || key.includes('writer') || key.includes('strateg')) {
    return { tone: 'emerald', color: '#34d399', roleLabel: 'Kontent & Matn' };
  }
  if (key.includes('design') || key.includes('creative') || key.includes('video') || key.includes('visual') || key.includes('media')) {
    return { tone: 'pink', color: '#f472b6', roleLabel: 'Kreativ & Media' };
  }
  if (key.includes('growth') || key.includes('community') || key.includes('publish') || key.includes('seo')) {
    return { tone: 'amber', color: '#fbbf24', roleLabel: 'O‘sish & Nashr' };
  }
  return { tone: 'violet', color: '#a78bfa', roleLabel: 'AI Mutaxassis' };
}
