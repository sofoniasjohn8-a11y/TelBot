/**
 * messagesRepo.js
 *
 * Data-access layer for the `messages` table.
 * All methods are synchronous (better-sqlite3 is a sync API).
 */

import db from './db.js';

// ─── Prepared statements ──────────────────────────────────────────────────────

const stmts = {
  insert: db.prepare(`
    INSERT OR IGNORE INTO messages
      (id, source_id, source_name, from_id, from_name, text, date, received_at)
    VALUES
      (@id, @sourceId, @sourceName, @fromId, @fromName, @text, @date, @receivedAt)
  `),

  findBySource: db.prepare(`
    SELECT
      id, source_id AS sourceId, source_name AS sourceName,
      from_id AS fromId, from_name AS fromName,
      text, date, received_at AS receivedAt
    FROM messages
    WHERE source_id = ?
    ORDER BY date DESC
    LIMIT ?
  `),

  findAll: db.prepare(`
    SELECT
      id, source_id AS sourceId, source_name AS sourceName,
      from_id AS fromId, from_name AS fromName,
      text, date, received_at AS receivedAt
    FROM messages
    ORDER BY date DESC
    LIMIT ?
  `),

  countAll: db.prepare(`SELECT COUNT(*) AS total FROM messages`),

  countBySource: db.prepare(`
    SELECT source_id AS sourceId, source_name AS sourceName, COUNT(*) AS count
    FROM messages
    GROUP BY source_id
  `),
};

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Inserts a message record. Silently ignores duplicates (INSERT OR IGNORE).
 *
 * @param {object} record
 * @param {string} record.id
 * @param {string} record.sourceId
 * @param {string} record.sourceName
 * @param {string|null} record.fromId
 * @param {string|null} record.fromName
 * @param {string} record.text
 * @param {string} record.date
 * @param {string} record.receivedAt
 */
export function insertMessage(record) {
  stmts.insert.run(record);
}

/**
 * Returns the most recent messages for a given source.
 *
 * @param {string|number} sourceId
 * @param {number} [limit=100]
 * @returns {object[]}
 */
export function findMessagesBySource(sourceId, limit = 100) {
  return stmts.findBySource.all(String(sourceId), limit);
}

/**
 * Returns the most recent messages across all sources.
 *
 * @param {number} [limit=100]
 * @returns {object[]}
 */
export function findAllMessages(limit = 100) {
  return stmts.findAll.all(limit);
}

/**
 * Returns total message count and a per-source breakdown.
 *
 * @returns {{ totalMessages: number, perSource: object }}
 */
export function getStats() {
  const { total } = stmts.countAll.get();
  const rows = stmts.countBySource.all();
  const perSource = {};
  for (const row of rows) {
    perSource[row.sourceId] = { sourceName: row.sourceName, count: row.count };
  }
  return { totalMessages: total, perSource };
}
