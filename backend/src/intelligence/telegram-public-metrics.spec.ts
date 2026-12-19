import {
  extractTelegramMessageId,
  extractTelegramPublicUsername,
  parseCompactCount,
  parseOldestTelegramMessageId,
  parseTelegramPublicChannelHtml,
} from './telegram-public-metrics';

describe('telegram-public-metrics', () => {
  it('extracts public usernames and ignores private numeric chat IDs', () => {
    expect(extractTelegramPublicUsername('@tech_tunez')).toBe('tech_tunez');
    expect(extractTelegramPublicUsername('tech_tunez')).toBe('tech_tunez');
    expect(extractTelegramPublicUsername('https://t.me/tech_tunez')).toBe('tech_tunez');
    expect(extractTelegramPublicUsername('https://t.me/s/tech_tunez/')).toBe('tech_tunez');
    expect(extractTelegramPublicUsername('-1001234567890')).toBeNull();
    expect(extractTelegramPublicUsername('')).toBeNull();
  });

  it('extracts numeric message IDs from plain, chatId:msgId, URL, and album formats', () => {
    expect(extractTelegramMessageId('42')).toBe('42');
    expect(extractTelegramMessageId('-1001234567890:88')).toBe('88');
    expect(extractTelegramMessageId('https://t.me/tech_tunez/105')).toBe('105');
    expect(extractTelegramMessageId('t.me/s/tech_tunez/204')).toBe('204');
    expect(extractTelegramMessageId('55,56,57')).toBe('55');
    expect(extractTelegramMessageId('msg_77')).toBe('77');
    expect(extractTelegramMessageId('')).toBeNull();
  });

  it('parses compact count strings accurately', () => {
    expect(parseCompactCount('452')).toBe(452);
    expect(parseCompactCount('1.2K')).toBe(1200);
    expect(parseCompactCount('3.5M')).toBe(3500000);
    expect(parseCompactCount('1 234')).toBe(1234);
    expect(parseCompactCount('bad')).toBeNull();
  });

  it('parses views, summed reactions, and comments from t.me/s HTML by message ID', () => {
    const html = `
      <div class="tgme_widget_message" data-post="tech_tunez/101">
        <div class="tgme_widget_message_reactions">
          <span class="tgme_reaction"><i>🔥</i>14</span>
          <span class="tgme_reaction"><i>👍</i>1.1K</span>
        </div>
        <span class="tgme_widget_message_views">2.4K</span>
        <a class="tgme_widget_message_replies" href="#">7 comments</a>
      </div>
      <div class="tgme_widget_message" data-post="tech_tunez/102">
        <span class="tgme_widget_message_views">318</span>
      </div>
      <div class="tgme_widget_message" data-post="other_channel/103">
        <span class="tgme_widget_message_views">999</span>
      </div>
    `;
    const parsed = parseTelegramPublicChannelHtml(html, 'tech_tunez');
    expect(parsed.get('101')).toEqual({
      messageId: '101',
      views: 2400,
      reactions: 1114,
      comments: 7,
    });
    expect(parsed.get('102')).toEqual({
      messageId: '102',
      views: 318,
      reactions: null,
      comments: null,
    });
    expect(parsed.has('103')).toBe(false);
    expect(parseOldestTelegramMessageId(html, 'tech_tunez')).toBe('101');
  });
});
