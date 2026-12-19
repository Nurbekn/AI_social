import { Injectable, Logger, ServiceUnavailableException } from '@nestjs/common';
import { DatabaseService } from '../database/database.service';
import { getConfiguredTarget, type TargetReader } from './integration-targets';
import { TelegramDeliveryRejected } from './delivery';
import { sanitizeTelegramHtml, stripTelegramHtml } from './telegram-html';
export type TelegramBusinessConnection = {
  id: string;
  user: { id: number; username?: string; first_name?: string; last_name?: string };
  user_chat_id: number;
  date: number;
  rights?: { can_reply?: boolean };
  can_reply?: boolean;
  is_enabled: boolean;
};
export type TelegramIncoming = {
  message_id: number; date: number; text?: string; caption?: string;
  business_connection_id?: string;
  is_automatic_forward?: boolean; sender_chat?: { id: number };
  from?: { id: number; is_bot: boolean; username?: string };
  chat: { id: number; type: string }; reply_to_message?: TelegramIncoming;
};
export type TelegramMyChatMember = {
  chat: { id: number; type: string; title?: string };
  from?: { id: number; username?: string; first_name?: string };
  new_chat_member: { status: string };
};
export type TelegramCallbackQuery = {
  id: string;
  from: { id: number; username?: string };
  message?: { message_id: number; chat: { id: number } };
  data?: string;
};
export type TelegramUpdate = {
  update_id: number;
  message?: TelegramIncoming;
  business_connection?: TelegramBusinessConnection;
  business_message?: TelegramIncoming;
  my_chat_member?: TelegramMyChatMember;
  callback_query?: TelegramCallbackQuery;
};
type TelegramMessage = { message_id: number; chat: { id: number } };

interface TelegramResponse<T> {
  ok: boolean;
  result?: T;
  error_code?: number;
  description?: string;
}
@Injectable()
export class TelegramService {
  private readonly logger = new Logger(TelegramService.name);
  private readonly chatUsernameCache = new Map<string, string>();
  constructor(private readonly db: DatabaseService) {}
  private getToken() {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token || !/^\d+:[\w-]+$/.test(token))
      throw new ServiceUnavailableException('Telegram is not configured');
    return token;
  }
  async getTarget(db: TargetReader = this.db) {
    const id = await getConfiguredTarget(db, 'telegram');
    if (!id || !/^-100\d+$/.test(id))
      throw new ServiceUnavailableException('Telegram channel not configured');
    return id;
  }
  private async request<T>(
    method:
      | 'setMyCommands'
      | 'deleteWebhook'
      | 'getBusinessConnection'
      | 'answerCallbackQuery'
      | 'editMessageText'
      | 'getUpdates'
      | 'getMe'
      | 'getChat'
      | 'getChatMember'
      | 'getChatMemberCount'
      | 'sendPhoto'
      | 'sendMessage'
      | 'sendVideo'
      | 'sendMediaGroup',
    body?: FormData,
  ): Promise<T> {
    try {
      const response = await fetch(
        `https://api.telegram.org/bot${this.getToken()}/${method}`,
        {
          method: 'POST',
          body,
          redirect: 'error',
          signal: AbortSignal.timeout(30000),
        },
      );
      const data = (await response
        .json()
        .catch(() => ({ ok: false }))) as TelegramResponse<T>;
      const code = data.error_code ?? (!response.ok ? response.status : undefined);
      const detail = [code, data.description?.trim()].filter(Boolean).join(': ');
      if (
        method.startsWith('send') &&
        data.ok === false &&
        data.error_code === response.status &&
        [400, 401, 403, 429].includes(response.status)
      )
        throw new TelegramDeliveryRejected(
          detail || `Telegram rejected ${method} (${response.status})`,
        );
      if (!response.ok || !data.ok || data.result == null)
        throw new ServiceUnavailableException(
          detail
            ? `Telegram ${method} failed (${detail})`
            : `Telegram ${method} failed`,
        );
      return data.result;
    } catch (error) {
      if (
        error instanceof TelegramDeliveryRejected ||
        error instanceof ServiceUnavailableException
      )
        throw error;
      const raw =
        error instanceof Error && error.message
          ? error.message
          : 'Telegram request failed';
      const sanitized = raw.replace(/bot\d+:[\w-]+/g, 'bot[REDACTED]');
      throw new ServiceUnavailableException(
        `Telegram ${method} failed: ${sanitized}`,
      );
    }
  }
  async memberCount(targetId?: string) {
    const form = new FormData();
    form.set('chat_id', targetId ?? await this.getTarget());
    const count = await this.request<number>('getChatMemberCount', form);
    if (!Number.isSafeInteger(count) || count < 0 || count > 2147483647)
      throw new ServiceUnavailableException(
        'Telegram returned an invalid member count',
      );
    return count;
  }

  async getChatUsername(targetId?: string): Promise<string | null> {
    const chatId = targetId ?? (await this.getTarget());
    const cached = this.chatUsernameCache.get(chatId);
    if (cached) return cached;
    const form = new FormData();
    form.set('chat_id', chatId);
    const chat = await this.request<{ username?: string }>('getChat', form);
    const username =
      typeof chat.username === 'string' && chat.username.trim()
        ? chat.username.trim().replace(/^@/, '')
        : null;
    if (username) {
      this.chatUsernameCache.set(chatId, username);
    }
    return username;
  }

  async status(targetId?: string) {
    const bot = await this.request<{ id: number; username: string }>('getMe');
    const chatId = targetId ?? await this.getTarget();
    const cb = new FormData();
    cb.set('chat_id', chatId);
    const chat = await this.request<{
      id: number;
      title: string;
      type: string;
      linked_chat_id?: number;
      username?: string;
    }>('getChat', cb);
    if (typeof chat.username === 'string' && chat.username.trim()) {
      const normalized = chat.username.trim().replace(/^@/, '');
      this.chatUsernameCache.set(chatId, normalized);
      this.chatUsernameCache.set(String(chat.id), normalized);
    }
    const mb = new FormData();
    mb.set('chat_id', chatId);
    mb.set('user_id', String(bot.id));
    const member = await this.request<{
      status: string;
      can_post_messages?: boolean;
    }>('getChatMember', mb);
    return {
      connected: true,
      bot: bot.username,
      channelId: String(chat.id),
      channel: chat.title,
      channelUsername: chat.username ?? null,
      publishingEnabled: process.env.ENABLE_TELEGRAM_PUBLISHING === 'true',
      channelRole: member.status,
      linkedDiscussion: Number.isSafeInteger(chat.linked_chat_id)
        ? String(chat.linked_chat_id)
        : null,
      canPublish:
        chat.type === 'channel' &&
        member.status === 'administrator' &&
        member.can_post_messages === true,
    };
  }
  async deleteWebhook(dropPendingUpdates = false) {
    const form = new FormData();
    form.set('drop_pending_updates', String(dropPendingUpdates));
    return this.request<boolean>('deleteWebhook', form);
  }
  async getBusinessConnection(businessConnectionId: string): Promise<TelegramBusinessConnection> {
    const form = new FormData();
    form.set('business_connection_id', businessConnectionId);
    return this.request<TelegramBusinessConnection>('getBusinessConnection', form);
  }
  async getBotIdentity() {
    const bot = await this.request<{ id: number; username: string }>('getMe');
    return { username: bot.username };
  }
  async getUpdates(offset?: number, timeout = 25) {
    const form = new FormData();
    form.set('timeout', String(timeout));
    form.set('limit', '30');
    form.set('allowed_updates', JSON.stringify(['message', 'business_connection', 'business_message', 'my_chat_member', 'callback_query']));
    if (offset !== undefined) form.set('offset', String(offset));
    return this.request<TelegramUpdate[]>('getUpdates', form);
  }
  async sendInlineKeyboard(
    chatId: string,
    text: string,
    buttons: Array<Array<{ text: string; callback_data: string }>>,
  ) {
    const form = new FormData();
    form.set('chat_id', chatId);
    form.set('text', text);
    form.set('reply_markup', JSON.stringify({ inline_keyboard: buttons }));
    return this.request<TelegramMessage>('sendMessage', form);
  }
  async answerCallbackQuery(callbackQueryId: string, text?: string) {
    const form = new FormData();
    form.set('callback_query_id', callbackQueryId);
    if (text) form.set('text', text);
    return this.request<boolean>('answerCallbackQuery', form);
  }
  async editMessageText(chatId: string, messageId: number, text: string) {
    const form = new FormData();
    form.set('chat_id', chatId);
    form.set('message_id', String(messageId));
    form.set('text', text);
    return this.request<TelegramMessage | boolean>('editMessageText', form);
  }
  async replyToMessage(chatId: string, messageId: number, text: string, keyboard?: string[][], businessConnectionId?: string) {
    const form = new FormData();
    form.set('chat_id', chatId);
    form.set('text', text);
    form.set('reply_parameters', JSON.stringify({ message_id: messageId, allow_sending_without_reply: true }));
    if (businessConnectionId) {
      form.set('business_connection_id', businessConnectionId);
    } else if (keyboard?.length) {
      form.set('reply_markup', JSON.stringify({ keyboard: keyboard.map(row => row.map(label => ({ text: label }))), resize_keyboard: true, is_persistent: true }));
    }
    return this.request<TelegramMessage>('sendMessage', form);
  }
  async registerBotCommands() {
    const form = new FormData();
    form.set('commands', JSON.stringify([
      { command: 'start', description: 'Botni boshlash' },
      { command: 'menu', description: 'Asosiy menyu' },
      { command: 'help', description: 'Yordam' },
      { command: 'taklif', description: 'Taklif yuborish' },
      { command: 'hamkorlik', description: 'Hamkorlik taklifi' },
      { command: 'privacy', description: 'Maxfiylik haqida' },
    ]));
    form.set('scope', JSON.stringify({ type: 'all_private_chats' }));
    return this.request<boolean>('setMyCommands', form);
  }
  private async sendWithHtmlFallback<T>(
    method: 'sendMessage' | 'sendPhoto' | 'sendVideo' | 'sendMediaGroup',
    text: string,
    buildForm: (content: string, useHtml: boolean) => FormData,
  ): Promise<T> {
    const safeHtml = sanitizeTelegramHtml(text);
    try {
      return await this.request<T>(method, buildForm(safeHtml, true));
    } catch (error) {
      if (
        error instanceof TelegramDeliveryRejected &&
        /can't parse entities/i.test(error.message)
      ) {
        this.logger.warn(
          `Telegram rejected HTML in ${method}, falling back to plain text: ${error.message}`,
        );
        return this.request<T>(method, buildForm(stripTelegramHtml(text), false));
      }
      throw error;
    }
  }

  publishText(chatId: string, text: string) {
    return this.sendWithHtmlFallback<TelegramMessage>('sendMessage', text, (content, useHtml) => {
      const form = new FormData();
      form.set('chat_id', chatId);
      form.set('text', content);
      if (useHtml) form.set('parse_mode', 'HTML');
      return form;
    });
  }

  async verifyOwnerChat() {
    const chatId = process.env.TELEGRAM_OWNER_CHAT_ID;
    if (!chatId || !/^[1-9]\d{0,15}$/.test(chatId))
      throw new ServiceUnavailableException('Owner Telegram chat is not configured');
    const form = new FormData();
    form.set('chat_id', chatId);
    const chat = await this.request<{ id: number; type: string }>('getChat', form);
    if (chat.type !== 'private' || String(chat.id) !== chatId)
      throw new ServiceUnavailableException('Owner chat must be a verified private chat');
    return chatId;
  }

  async sendOwnerAlert(text: string) {
    const chatId = await this.verifyOwnerChat();
    const message = await this.publishText(chatId, text.slice(0, 3500));
    if (String(message.chat.id) !== chatId || !Number.isSafeInteger(message.message_id))
      throw new ServiceUnavailableException('Notification receipt is unconfirmed');
    return message;
  }

  publishVideo(chatId: string, caption: string, video: Blob) {
    return this.sendWithHtmlFallback<TelegramMessage>('sendVideo', caption, (content, useHtml) => {
      const form = new FormData();
      form.set('chat_id', chatId);
      form.set('caption', content);
      if (useHtml) form.set('parse_mode', 'HTML');
      form.set('video', video, 'post.mp4');
      form.set('supports_streaming', 'true');
      return form;
    });
  }

  publishAlbum(chatId: string, caption: string, images: Buffer[]) {
    return this.sendWithHtmlFallback<TelegramMessage[]>('sendMediaGroup', caption, (content, useHtml) => {
      const form = new FormData();
      form.set('chat_id', chatId);
      const media = images.map((image, index) => {
        const name = 'slide' + index;
        form.set(
          name,
          new Blob([new Uint8Array(image)], { type: 'image/png' }),
          name + '.png',
        );
        return {
          type: 'photo',
          media: 'attach://' + name,
          ...(index === 0 ? { caption: content, ...(useHtml ? { parse_mode: 'HTML' } : {}) } : {}),
        };
      });
      form.set('media', JSON.stringify(media));
      return form;
    });
  }

  publishPhoto(chatId: string, caption: string, image: Uint8Array) {
    return this.sendWithHtmlFallback<TelegramMessage>('sendPhoto', caption, (content, useHtml) => {
      const form = new FormData();
      form.set('chat_id', chatId);
      form.set('caption', content);
      if (useHtml) form.set('parse_mode', 'HTML');
      const jpeg = image[0] === 0xff && image[1] === 0xd8;
      form.set(
        'photo',
        new Blob([new Uint8Array(image)], {
          type: jpeg ? 'image/jpeg' : 'image/png',
        }),
        jpeg ? 'post.jpg' : 'post.png',
      );
      return form;
    });
  }
}
