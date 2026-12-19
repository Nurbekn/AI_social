jest.mock('../database/database.service', () => ({
  DatabaseService: class DatabaseService {},
}));
jest.mock('../publishing/telegram.service', () => ({
  TelegramService: class TelegramService {},
}));

import { BotMenuService } from './bot-menu.service';
import type { DatabaseService } from '../database/database.service';
import type { TelegramService } from '../publishing/telegram.service';

describe('Telegram menu', () => {
  it.each(['/start', '/start@fixture_bot referral', '/menu'])(
    'returns the saved keyboard for %s without provider inference or delivery',
    async (command) => {
      const status = jest.fn();
      const service = new BotMenuService({
        telegramCommunityConfig: {
          upsert: jest.fn().mockResolvedValue({
            welcomeText: 'Welcome to the fixture',
            menu: [{ action: 'resources', label: 'Resources' }],
          }),
        },
      } as unknown as DatabaseService, { status } as unknown as TelegramService);
      await expect(service.handle(command)).resolves.toMatchObject({
        kind: 'reply',
        text: expect.stringContaining('Welcome to the fixture'),
        keyboard: [['Resources']],
      });
      expect(status).not.toHaveBeenCalled();
    },
  );
});
