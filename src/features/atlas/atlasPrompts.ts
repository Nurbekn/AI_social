import { CalendarDays, CalendarCheck, CalendarClock, Clapperboard, PenLine, TrendingUp } from "lucide-react";
import type { LucideIcon } from "lucide-react";

interface AtlasPrompt {
  id: string;
  title: string;
  description: string;
  prompt: string;
  icon: LucideIcon;
}

export const atlasPrompts: AtlasPrompt[] = [
  { id: 'today', title: 'Bugungi vazifalar', description: 'Bugungi ishlar va topshiriqlar', prompt: 'Bugungi vazifalarni ko‘rsat.', icon: CalendarCheck },
  { id: 'tomorrow', title: 'Ertangi kontent', description: '3 ta post tayyorlash rejasi', prompt: 'Ertaga soat 10:00, 14:00 va 18:00 da uchta post tayyorla.', icon: CalendarClock },
  {
    id: "content",
    title: "Kontent yaratish",
    description: "Yangi post va kreativ g‘oyalar",
    prompt: "Brendimiz uchun bugungi foydali kontent g‘oyalarini taklif qil.",
    icon: PenLine,
  },
  {
    id: "trends",
    title: "Trendlarni topish",
    description: "Dolzarb trend va imkoniyatlar",
    prompt: "Instagram va Telegram uchun brendimizga mos professional trendlarni top. Misollar va manbalarni ko‘rsat.",
    icon: TrendingUp,
  },
  {
    id: "video",
    title: "Video montaj",
    description: "Professional Reels va dublyaj",
    prompt: "Brendimiz uchun professional qisqa video g‘oyasi va montaj rejasini tayyorla.",
    icon: Clapperboard,
  },
  {
    id: "strategy",
    title: "Haftalik strategiya",
    description: "Kontent va rivojlanish rejasi",
    prompt: "Keyingi hafta uchun kontent va rivojlanish strategiyasini ishlab chiq.",
    icon: CalendarDays,
  },
];
