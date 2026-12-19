import { Injectable, BadRequestException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { TelegramService } from '../publishing/telegram.service';

const DEFAULT_MENU = [
  { action: 'ai', label: '🤖 AI bilan suhbat' },
  { action: 'latest', label: '📰 So‘nggi postlar' },
  { action: 'trends', label: '🔥 Trendlar' },
  { action: 'coding', label: '💻 Dasturlash' },
  { action: 'resources', label: '📚 Resurslar' },
  { action: 'suggestion', label: '💡 Taklif' },
  { action: 'partner', label: '🤝 Hamkorlik' },
  { action: 'channel', label: '📢 Kanalimiz' },
  { action: 'about', label: 'ℹ️ Bot haqida' },
] as const;
const PRIVACY = 'Men AI yordamchiman. Xabarlaringiz javob tayyorlash uchun AI orqali qayta ishlanishi va tizimda saqlanishi mumkin. Maxfiy ma’lumot yubormang.';
const DEFAULT_WELCOME = 'Assalomu alaykum! 👋\n\nTechTunez AI yordamchisiga xush kelibsiz.\n\nSizga qanday yordam bera olaman?';
type MenuButton = { action: string; label: string };
function isMenuButton(item: unknown): item is MenuButton {
  return !!item && typeof item === 'object' && !Array.isArray(item) && 'action' in item && typeof item.action === 'string' && 'label' in item && typeof item.label === 'string';
}
type MenuResponse = { kind: 'reply'; text: string; keyboard: string[][] } | { kind: 'escalate'; reason: string } | null;
@Injectable()
export class BotMenuService {
  constructor(private readonly db: DatabaseService, private readonly telegram: TelegramService) {}
  private config() { return this.db.telegramCommunityConfig.upsert({ where: { id: 'owner' }, update: {}, create: { id: 'owner' } }); }
  async settings() {
    const config = await this.config();
    const saved = config.menu;
    const menu: MenuButton[] = Array.isArray(saved) && saved.length && saved.every(isMenuButton)
      ? (saved as MenuButton[]).map(item => ({ action: item.action, label: item.label })) : DEFAULT_MENU.map(item => ({ ...item }));
    return { welcomeText: config.welcomeText || DEFAULT_WELCOME, menu, trendsText: config.trendsText, resourcesText: config.resourcesText };
  }
  async update(input: unknown) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new BadRequestException('Invalid settings');
    const { welcomeText, menu, trendsText, resourcesText } = input as Record<string, unknown>;
    if (typeof welcomeText !== 'string' || !welcomeText.trim() || welcomeText.length > 1500 || typeof trendsText !== 'string' || trendsText.length > 3000 || typeof resourcesText !== 'string' || resourcesText.length > 3000 || !Array.isArray(menu) || menu.length < 1 || menu.length > 9)
      throw new BadRequestException('Invalid menu configuration');
    const actions = new Set<string>();
    const labels = new Set<string>();
    const cleaned: MenuButton[] = menu.map((item: unknown) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) throw new BadRequestException('Invalid button');
      const { action, label } = item as Record<string, unknown>;
      if (typeof action !== 'string' || typeof label !== 'string' || !label.trim() || label.length > 50 || label.trim().startsWith('/') || !DEFAULT_MENU.some(button => button.action === action) || actions.has(action) || labels.has(label.trim())) throw new BadRequestException('Invalid or duplicate button');
      actions.add(action); labels.add(label.trim());
      return { action, label: label.trim() };
    });
    await this.config();
    await this.db.telegramCommunityConfig.update({ where: { id: 'owner' }, data: { welcomeText: welcomeText.trim(), menu: cleaned, trendsText: trendsText.trim(), resourcesText: resourcesText.trim(), revision: { increment: 1 } } });
    return this.settings();
  }
  registerCommands() { return this.telegram.registerBotCommands(); }
  async handle(text: string): Promise<MenuResponse> {
    const settings = await this.settings();
    const menu = settings.menu;
    const keyboard: string[][] = [];
    for (let i = 0; i < menu.length; i += 2) keyboard.push(menu.slice(i, i + 2).map(button => button.label));
    const reply = (text: string): MenuResponse => ({ kind: 'reply', text, keyboard });
    const value = text.trim();
    const command = value.split(/\s+/)[0].split('@')[0].toLowerCase();
    const argument = value.replace(/^\S+\s*/, '').trim();
    if (['/start', '/menu'].includes(command)) return reply(settings.welcomeText + '\n\n' + PRIVACY);
    if (command === '/help') return reply('Menyudan kerakli bo‘limni tanlang yoki savolingizni yozing.');
    if (command === '/privacy') return reply(PRIVACY);
    if (command === '/taklif') return argument ? { kind: 'escalate', reason: 'Telegram foydalanuvchisidan yangi taklif.' } : reply('Taklifingizni /taklif so‘zidan keyin yozing.');
    if (command === '/hamkorlik') return argument ? { kind: 'escalate', reason: 'Yangi biznes hamkorlik taklifi.' } : reply('Hamkorlik taklifingizni /hamkorlik so‘zidan keyin yozing.');
    if (command.startsWith('/')) return reply('Buyruq topilmadi. /menu orqali menyuni oching.');
    const action = menu.find(button => button.label === value)?.action;
    switch (action) {
      case 'ai': return reply('Savolingizni yozing. AI yordamchimiz javob beradi.');
      case 'coding': return reply('Qaysi dasturlash tili yoki mavzu bo‘yicha yordam kerak? Savolingizni yozing.');
      case 'suggestion': return reply('Taklifingizni quyidagi shaklda yuboring:\n\n/taklif Sizning taklifingiz');
      case 'partner': return reply('Hamkorlik taklifingizni yozing:\n\n/hamkorlik Taklif haqida ma’lumot');
      case 'trends': return reply(settings.trendsText || 'Hozircha yangi trendlar e’lon qilinmagan.');
      case 'resources': return reply(settings.resourcesText || 'Hozircha yangi resurslar e’lon qilinmagan.');
      case 'about': return reply('TechTunez AI — texnologiya va dasturlash bo‘yicha virtual yordamchi.\n\n' + PRIVACY);
      case 'channel':
      case 'latest': {
        const status = await this.telegram.status();
        const username = status.channelUsername;
        if (!username || !/^[a-zA-Z0-9_]+$/.test(username)) return reply('Ochiq kanal havolasi mavjud emas.');
        const channelUrl = `https://t.me/${username}`;
        if (action === 'channel') return reply(`Bizning Telegram kanalimiz:\n${channelUrl}`);
        const posts = await this.db.publication.findMany({ where: { platform: 'telegram', targetId: status.channelId, status: 'PUBLISHED', externalId: { not: null } }, orderBy: { publishedAt: 'desc' }, take: 5, select: { externalId: true } });
        const links = posts.filter(post => /^\d+$/.test(post.externalId ?? '')).map((post, index) => `${index + 1}. ${channelUrl}/${post.externalId}`);
        return reply(links.length ? 'So‘nggi postlar:\n\n' + links.join('\n') : `Postlar kanalimizda:\n${channelUrl}`);
      }
      default: return null;
    }
  }
}
