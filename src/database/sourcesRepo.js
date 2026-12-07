/**
 * sourcesRepo.js
 *
 * Data-access layer for the `sources` table.
 * All methods are synchronous (better-sqlite3 is a sync API).
 */

import db from './db.js';

// ─── Prepared statements ──────────────────────────────────────────────────────

const stmts = {
  upsert: db.prepare(`
    INSERT INTO sources (id, title, type, added_at, message_count)
    VALUES (@id, @title, @type, @addedAt, 0)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      type  = excluded.type
  `),

  remove: db.prepare(`
    DELETE FROM sources WHERE id = ?
  `),

  findById: db.prepare(`
    SELECT id, title, type, added_at AS addedAt, message_count AS messageCount
    FROM sources
    WHERE id = ?
  `),

  findAll: db.prepare(`
    SELECT id, title, type, added_at AS addedAt, message_count AS messageCount
    FROM sources
    ORDER BY added_at ASC
  `),

  incrementCount: db.prepare(`
    UPDATE sources SET message_count = message_count + 1 WHERE id = ?
  `),
};

// ─── Public API ───────────────────────────────────────────────────────────────

/**
 * Inserts a new source or refreshes title/type if it already exists.
 *
 * @param {{ id: string, title: string, type: string }} params
 * @returns {{ source: object, isNew: boolean }}
 */
export function upsertSource({ id, title, type }) {
  const existing = stmts.findById.get(String(id));
  stmts.upsert.run({ id: String(id), title, type, addedAt: new Date().toISOString() });
  const source = stmts.findById.get(String(id));
  return { source, isNew: !existing };
}

/**
 * Deletes a source (and its messages via CASCADE).
 *
 * @param {string|number} id
 * @returns {boolean}
 */
export function deleteSource(id) {
  const result = stmts.remove.run(String(id));
  return result.changes > 0;
}

/**
 * Returns one source by ID, or undefined.
 *
 * @param {string|number} id
 * @returns {object|undefined}
 */
export function findSourceById(id) {
  return stmts.findById.get(String(id));
}

/**
 * Returns all sources ordered by when they were added.
 *
 * @returns {object[]}
 */
export function findAllSources() {
  return stmts.findAll.all();
}

/**
 * Increments the message counter for a source.
 *
 * @param {string|number} id
 */
export function incrementMessageCount(id) {
  stmts.incrementCount.run(String(id));
}
