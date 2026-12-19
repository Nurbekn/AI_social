import {
  CalendarDays,
  Inbox,
  Layers,
  Orbit,
  Radio,
  Settings,
  TrendingUp,
  Users,
} from 'lucide-react';

import type { LucideIcon } from 'lucide-react';

export interface NavigationItem {
  label: string;
  path: string;
  icon: LucideIcon;
  description: string;
  keywords: string[];
}

interface NavigationGroup {
  label: string;
  items: NavigationItem[];
}

export const navigation: NavigationGroup[] = [
  {
    label: 'Ish maydoni',
    items: [
      {
        label: 'Atlas',
        path: '/',
        icon: Orbit,
        description: 'AI yordamchingiz',
        keywords: ['chat', 'buyruq', 'yordamchi'],
      },
    ],
  },
  {
    label: 'Boshqaruv',
    items: [
      {
        label: 'Kanallar',
        path: '/channels',
        icon: Radio,
        description: 'Kanallarni ulash va boshqarish',
        keywords: ['telegram', 'instagram', 'bot', 'kanal', 'zernio', 'connect'],
      },
      {
        label: 'Kontent',
        path: '/studio',
        icon: Layers,
        description: 'Postlar, rasmlar va videolar',
        keywords: ['post', 'rasm', 'video', 'reels'],
      },
      {
        label: 'Taqvim',
        path: '/planner',
        icon: CalendarDays,
        description: 'Nashrlar va vazifalar jadvali',
        keywords: ['reja', 'jadval', 'task'],
      },
      {
        label: 'Xabarlar',
        path: '/inbox',
        icon: Inbox,
        description: 'Xabarlar va tasdiqlashlar',
        keywords: ['xabar', 'notification'],
      },
      {
        label: 'Tahlil',
        path: '/growth',
        icon: TrendingUp,
        description: 'Auditoriya va rivojlanish',
        keywords: ['trend', 'statistika', 'kpi'],
      },
      {
        label: 'AI jamoa',
        path: '/agents',
        icon: Users,
        description: 'AI xodimlar va majlislar',
        keywords: ['agent', 'office', 'jamoa', 'ceo'],
      },
    ],
  },
  {
    label: 'Tizim',
    items: [
      {
        label: 'Sozlamalar',
        path: '/settings',
        icon: Settings,
        description: 'AI va workspace sozlamalari',
        keywords: ['api', 'gpt', 'gemini', 'token'],
      },
    ],
  },
];

export const navigationItems = navigation.flatMap(group => group.items);
