import type { AtlasExecution } from '../../services/atlasApi';

export type AtlasDrawerMode = 'closed' | 'canvas' | 'activity' | 'prompts' | 'today';

export interface ActiveCanvasItem {
  turnId: string;
  execution: AtlasExecution;
  request: string;
}

export function describeExecution(execution: AtlasExecution): {
  title: string;
  badge: string;
  kind: 'draft' | 'workflow' | 'approval' | 'project' | 'data';
} {
  const data = execution.data;
  if (execution.approval || execution.type === 'PROPOSAL') {
    return { title: 'Tasdiq va taklif', badge: 'Kutilmoqda', kind: 'approval' };
  }
  if (execution.workflowId) {
    return { title: 'Vazifa jarayoni', badge: 'Faol', kind: 'workflow' };
  }
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    if ('kind' in data && (data.kind === 'carousel' || data.kind === 'video')) {
      return {
        title: data.kind === 'video' ? 'Video loyiha' : 'Carousel loyiha',
        badge: 'Studio',
        kind: 'project',
      };
    }
    if ('topic' in data && ('text' in data || 'preview' in data)) {
      const platform =
        'platform' in data && typeof data.platform === 'string'
          ? data.platform.charAt(0).toUpperCase() + data.platform.slice(1)
          : 'Post';
      return { title: `${platform} · Qoralama`, badge: 'Qoralama', kind: 'draft' };
    }
    if ('blockers' in data && 'readyDrafts' in data) {
      const count = Array.isArray(data.blockers) ? data.blockers.length : 0;
      return {
        title: 'Nashr diagnostikasi',
        badge: count === 0 ? 'Tayyor' : `${count} cheklov`,
        kind: 'data',
      };
    }
    if ('publicationId' in data && 'status' in data) {
      return {
        title: 'Nashr natijasi',
        badge: String(data.status),
        kind: 'data',
      };
    }
  }
  if (Array.isArray(data)) {
    return { title: `Natijalar (${data.length})`, badge: 'Ro‘yxat', kind: 'data' };
  }
  return { title: 'Atlas Canvas', badge: execution.type || 'Natija', kind: 'data' };
}
