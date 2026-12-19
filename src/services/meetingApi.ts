import { apiRequest } from './apiClient';

export interface MeetingMessage { speaker: string; content: string; error: boolean }
export interface MeetingSession {
  id: string;
  topic: string;
  participantIds: string[];
  status: 'ACTIVE' | 'ENDED';
  transcript: MeetingMessage[];
  createdAt: string;
  endedAt: string | null;
}
interface MeetingSnapshot {
  meeting: MeetingSession | null;
  busy: boolean;
  speaker: string;
  history: Pick<MeetingSession, 'id' | 'topic' | 'status' | 'createdAt'>[];
}
const base = '/api/meetings';
export interface MeetingDecision { id: string; objective: string; startedAt: string | null; createdAt: string }
export const meetingApi = {
  snapshot: () => apiRequest<MeetingSnapshot>(base),
  get: (id: string) => apiRequest<MeetingSession>(`${base}/${id}`),
  start: (topic: string, participantIds: string[]) => apiRequest<MeetingSession>(base, 'POST', 30000, { topic, participantIds }),
  discuss: (id: string, question: string) => apiRequest<MeetingSession>(`${base}/${id}/discuss`, 'POST', 600000, { question }),
  end: (id: string) => apiRequest<MeetingSession>(`${base}/${id}/end`, 'POST'),
  decisions: (id: string) => apiRequest<MeetingDecision[]>(`${base}/${id}/decisions`),
  createDecision: (id: string, agentId: string, task: string, deliverable: string) => apiRequest<{ id: string }>(`${base}/${id}/decisions`, 'POST', 30000, { agentId, task, deliverable }),
};
