import type {
  ChannelTimes,
  SetupBrand,
  SetupPlatform,
} from '../../services/setupApi';

const KEY = 'ai-os:setup-draft:v1';

export type SetupDraft = {
  step: number;
  selected: SetupBrand | null;
  name: string;
  audience: string;
  tone: string;
  language: string;
  topics: string;
  rules: string;
  channels: SetupPlatform[];
  primary: SetupPlatform;
  times: string[];
  schedules?: ChannelTimes[];
  interval: number;
  mode: 'COPILOT' | 'AUTONOMOUS';
  resumeExisting: boolean;
  allowTextOnly: boolean;
  ownerAlerts: boolean;
  autoRender?: boolean;
};

export function readSetupDraft(): SetupDraft | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;

    const draft = JSON.parse(raw) as SetupDraft;
    if (
      !draft ||
      !Number.isInteger(draft.step) ||
      draft.step < 0 ||
      draft.step > 4 ||
      typeof draft.name !== 'string' ||
      typeof draft.topics !== 'string' ||
      !Array.isArray(draft.channels) ||
      !Array.isArray(draft.times)
    ) {
      return null;
    }

    return draft;
  } catch {
    return null;
  }
}

export function saveSetupDraft(draft: SetupDraft): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearSetupDraft() {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Storage unavailable
  }
}
