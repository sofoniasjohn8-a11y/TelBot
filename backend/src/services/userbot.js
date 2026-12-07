/**
 * userbot.js
 *
 * Personal-account collector (MTProto via teleproto).
 *
 * Your own Telegram account joins and reads chats — including groups you
 * are already a member of and ones you join later via invite link.
 * This runs alongside the bot: the bot stays the command interface,
 * the userbot is purely a message reader. It never sends anything.
 *
 * Requires three env vars:
 *   TELEGRAM_API_ID
 *   TELEGRAM_API_HASH
 *   TELEGRAM_SESSION_STRING   (produced by scripts/login-userbot.js)
 */

import { TelegramClient, Api } from 'teleproto';
import { StringSession } from 'teleproto/sessions';
import env from '../config/env.js';
import { isMonitored, getSource, addSource, bumpMessageCount } from './sourceManager.js';
import { insertMessage } from '../database/messagesRepo.js';

let client = null;

/** Cache of userId → display name, to avoid repeated entity lookups */
const nameCache = new Map();

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Computes the "marked" chat ID string (same format the Bot API uses)
 * from a teleproto entity.
 *
 * @param {object} entity — Api.Channel | Api.Chat
 * @returns {string}
 */
export function markedId(entity) {
  if (entity.className === 'Channel') return `-100${String(entity.id)}`;
  if (entity.className === 'Chat')   return `-${String(entity.id)}`;
  return String(entity.id);
}

/**
 * Maps an entity to our source type string.
 *
 * @param {object} entity
 * @returns {string} 'channel' | 'supergroup' | 'group'
 */
function sourceType(entity) {
  if (entity.className === 'Channel') {
    if (entity.broadcast) return 'channel';
    return 'supergroup';          // megagroup
  }
  return 'group';
}

/**
 * Resolves a sender's display name, with caching.
 *
 * @param {bigint|number} userId
 * @returns {Promise<string|null>}
 */
async function senderName(userId) {
  if (!userId) return null;
  const key = String(userId);
  if (nameCache.has(key)) return nameCache.get(key);

  try {
    const entity = await client.getEntity(key);
    const name =
      [entity.firstName, entity.lastName].filter(Boolean).join(' ') ||
      entity.username ||
      'Unknown';
    nameCache.set(key, name);
    return name;
  } catch {
    return null;
  }
}

// ─── Message collection ───────────────────────────────────────────────────────

/**
 * Persists one userbot message if its chat is monitored.
 *
 * @param {object} m — teleproto Message
 */
async function collectMessage(m) {
  const chatId = String(m.chatId);
  if (!chatId || !isMonitored(chatId)) return;

  const text = m.message;               // teleproto: text lives in .message
  if (!text) return;                    // media-only, stickers etc.

  const source = getSource(chatId);
  const fromId = m.fromId?.userId ? String(m.fromId.userId) : null;
  const fromName = fromId ? await senderName(fromId) : null;

  const record = {
    id:          `${chatId}:${m.id}`,
    sourceId:    chatId,
    sourceName:  source?.title ?? 'Unknown',
    fromId,
    fromName,
    text,
    date:        new Date(m.date * 1000).toISOString(),
    receivedAt:  new Date().toISOString(),
  };

  insertMessage(record);      // INSERT OR IGNORE — dedupes vs the bot collector
  bumpMessageCount(chatId);

  console.log(`[userbot] Saved message from "${record.sourceName}": "${text.slice(0, 80)}"`);
}

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Returns true when the userbot is configured and connected.
 */
export function isUserbotRunning() {
  return !!client && client.connected;
}

/**
 * Starts the userbot and begins collecting messages from monitored sources.
 * No-op (with a console warning) when credentials are missing.
 */
export async function startUserbot() {
  if (!env.telegramApiId || !env.telegramApiHash || !env.telegramSessionString) {
    console.warn(
      '[userbot] ✖ Not configured — set TELEGRAM_API_ID, TELEGRAM_API_HASH and ' +
      'TELEGRAM_SESSION_STRING in .env to enable personal-account collection.'
    );
    return;
  }

  const session = new StringSession(env.telegramSessionString);
  client = new TelegramClient(session, env.telegramApiId, env.telegramApiHash, {
    connectionRetries: 5,
  });

  await client.connect();

  if (!await client.isUserAuthorized()) {
    console.error(
      '[userbot] ✖ Session is no longer authorized. Re-run: node scripts/login-userbot.js'
    );
    return;
  }

  client.addEventHandler((event) => {
    // NewMessage events for every chat the account can see
    for (const m of event.messages ?? []) {
      collectMessage(m).catch((err) =>
        console.error('[userbot] collect error:', err.message)
      );
    }
  });

  const me = await client.getMe();
  console.log(`[userbot] ✔ Connected as ${me.username ?? me.firstName} (personal account).`);
}

/**
 * Stops the userbot gracefully.
 */
export async function stopUserbot() {
  if (client) {
    await client.disconnect();
    console.log('[userbot] Disconnected.');
  }
}

/**
 * Lists the groups and channels the personal account belongs to.
 * Used by the /sources mychats command.
 *
 * @returns {Promise<{id: string, title: string, type: string}[]>}
 */
export async function listMyChats() {
  if (!isUserbotRunning()) throw new Error('Userbot is not running.');

  const dialogs = await client.getDialogs({ limit: 200 });
  const chats = [];

  for (const d of dialogs) {
    const entity = d.entity ?? d.chat;
    if (!entity) continue;
    if (entity.className !== 'Channel' && entity.className !== 'Chat') continue; // skip users

    chats.push({
      id:    markedId(entity),
      title: d.title ?? entity.title ?? 'Unknown',
      type:  sourceType(entity),
    });
  }

  return chats;
}

/**
 * Joins a group or channel via public username or invite link,
 * then registers it as a monitored source.
 *
 * Supported link forms:
 *   https://t.me/<username>
 *   @<username>
 *   https://t.me/+<hash>          (private invite)
 *   https://t.me/joinchat/<hash>  (legacy private invite)
 *
 * @param {string} link
 * @returns {Promise<{ id: string, title: string, type: string }>}
 */
export async function joinChat(link) {
  if (!isUserbotRunning()) throw new Error('Userbot is not running.');

  const cleaned = link.trim().replace(/^https?:\/\/(t\.me|telegram\.me)\//i, '').replace(/^@/, '');

  // ── Private invite ────────────────────────────────────────────────────
  const privateHash = cleaned.startsWith('+')
    ? cleaned.slice(1)
    : cleaned.startsWith('joinchat/')
      ? cleaned.slice('joinchat/'.length)
      : null;

  if (privateHash) {
    const result = await client.invoke(
      new Api.messages.ImportChatInvite({ hash: privateHash })
    );

    const chat = result.chats?.[0];
    if (!chat) throw new Error('Join succeeded but no chat was returned.');

    const info = { id: markedId(chat), title: chat.title ?? 'Unknown', type: sourceType(chat) };
    addSource(info);
    return info;
  }

  // ── Public username ───────────────────────────────────────────────────
  const username = cleaned.split('/')[0].split('?')[0];
  if (!username) throw new Error('Could not parse a username from that link.');

  await client.joinChannel(username);
  const entity = await client.getEntity(username);

  const info = { id: markedId(entity), title: entity.title ?? username, type: sourceType(entity) };
  addSource(info);
  return info;
}
