/**
 * subscribersRepo.js
 *
 * Data-access layer for the `subscribers` table.
 * Subscribers are Telegram chat IDs that have opted in to receive
 * scheduled intelligence reports.
 */

import db from './db.js';

const stmts = {
  upsert: db.prepare(`
    INSERT INTO subscribers (chat_id, first_name, username, subscribed_at)
    VALUES (@chatId, @firstName, @username, @subscribedAt)
    ON CONFLICT(chat_id) DO UPDATE SET
      first_name = excluded.first_name,
      username   = excluded.username
  `),

  remove: db.prepare(`
    DELETE FROM subscribers WHERE chat_id = ?
  `),

  findById: db.prepare(`
    SELECT chat_id AS chatId, first_name AS firstName, username,
           subscribed_at AS subscribedAt, overnight, daily, weekly
    FROM subscribers WHERE chat_id = ?
  `),

  findAll: db.prepare(`
    SELECT chat_id AS chatId, first_name AS firstName, username,
           subscribed_at AS subscribedAt, overnight, daily, weekly
    FROM subscribers
    ORDER BY subscribed_at ASC
  `),

  updatePrefs: db.prepare(`
    UPDATE subscribers
    SET overnight = @overnight, daily = @daily, weekly = @weekly
    WHERE chat_id = @chatId
  `),
};

/**
 * Subscribes a chat. Safe to call multiple times — updates name on repeat.
 *
 * @param {{ chatId: string, firstName: string, username: string }} params
 * @returns {{ isNew: boolean }}
 */
export function subscribe({ chatId, firstName, username }) {
  const existing = stmts.findById.get(String(chatId));
  stmts.upsert.run({
    chatId:       String(chatId),
    firstName:    firstName ?? null,
    username:     username  ?? null,
    subscribedAt: new Date().toISOString(),
  });
  return { isNew: !existing };
}

/**
 * Unsubscribes a chat.
 *
 * @param {string|number} chatId
 * @returns {boolean}
 */
export function unsubscribe(chatId) {
  const result = stmts.remove.run(String(chatId));
  return result.changes > 0;
}

/**
 * Returns whether a chat is subscribed.
 *
 * @param {string|number} chatId
 * @returns {boolean}
 */
export function isSubscribed(chatId) {
  return !!stmts.findById.get(String(chatId));
}

/**
 * Returns all subscribers.
 *
 * @returns {object[]}
 */
export function getAllSubscribers() {
  return stmts.findAll.all();
}

/**
 * Returns subscribers who have a specific report type enabled.
 *
 * @param {'overnight'|'daily'|'weekly'} type
 * @returns {object[]}
 */
export function getSubscribersForReport(type) {
  return stmts.findAll.all().filter((s) => s[type] === 1);
}
