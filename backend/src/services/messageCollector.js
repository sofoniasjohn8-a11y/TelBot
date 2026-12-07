/**
 * messageCollector.js
 *
 * Listens to incoming Telegram messages and persists those from monitored
 * sources to the SQLite database via messagesRepo.
 */

import { isMonitored, getSource, bumpMessageCount } from './sourceManager.js';
import { insertMessage, findAllMessages, findMessagesBySource, getStats } from '../database/messagesRepo.js';

// ─── Listener ─────────────────────────────────────────────────────────────────

/**
 * Builds a message record from a Telegram message object.
 *
 * @param {object} msg   — raw Telegram message
 * @param {object} source — source record from the DB
 * @returns {object}
 */
function buildRecord(msg, source) {
  const fromName = msg.from
    ? [msg.from.first_name, msg.from.last_name].filter(Boolean).join(' ') ||
      msg.from.username ||
      'Unknown'
    : null;

  return {
    id:         `${msg.chat.id}:${msg.message_id}`,
    sourceId:   String(msg.chat.id),
    sourceName: source?.title ?? 'Unknown',
    fromId:     msg.from ? String(msg.from.id) : null,
    fromName,
    text:       msg.text,
    date:       new Date(msg.date * 1000).toISOString(),
    receivedAt: new Date().toISOString(),
  };
}

/**
 * Attaches message and channel_post listeners to the bot instance.
 * Safe to call once after the bot is initialised.
 *
 * @param {import('node-telegram-bot-api')} bot
 */
export function startCollecting(bot) {
  // Regular group/supergroup messages
  bot.on('message', (msg) => {
    const chatId = msg.chat?.id;
    const monitored = chatId ? isMonitored(chatId) : false;

    console.log(`[collector] message | chat: ${chatId} | type: ${msg.chat?.type} | monitored: ${monitored} | text: "${(msg.text ?? '').slice(0, 50)}"`);

    if (!chatId || !monitored || !msg.text) return;

    const record = buildRecord(msg, getSource(chatId));
    insertMessage(record);
    bumpMessageCount(chatId);

    console.log(`[collector] ✔ Saved message from "${record.sourceName}": "${record.text.slice(0, 80)}"`);
  });

  // Channel posts (broadcast channels)
  bot.on('channel_post', (msg) => {
    const chatId = msg.chat?.id;
    if (!chatId || !isMonitored(chatId) || !msg.text) return;

    const record = buildRecord(msg, getSource(chatId));
    insertMessage(record);
    bumpMessageCount(chatId);

    console.log(`[collector] Saved channel post from "${record.sourceName}": "${record.text.slice(0, 80)}"`);
  });

  console.log('[collector] ✔ Message collector started.');
}

// ─── Query helpers (called by routes) ────────────────────────────────────────

/**
 * Returns collected messages, optionally filtered by source.
 *
 * @param {object} [opts]
 * @param {string} [opts.sourceId]
 * @param {number} [opts.limit=100]
 * @returns {object[]}
 */
export function getMessages({ sourceId, limit = 100 } = {}) {
  return sourceId
    ? findMessagesBySource(sourceId, limit)
    : findAllMessages(limit);
}

/**
 * Returns total message count and per-source breakdown.
 *
 * @returns {object}
 */
export function getCollectionStats() {
  return getStats();
}
