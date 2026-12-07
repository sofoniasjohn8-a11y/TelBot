/**
 * analysesRepo.js
 *
 * Data-access layer for the `analyses` table.
 * Stores cached AI-generated analysis results so the same time window is
 * never sent to OpenAI twice within the cache TTL.
 */

import db from './db.js';

/** Cache TTL in milliseconds — results older than this are considered stale */
const CACHE_TTL_MS = 10 * 60 * 1000; // 10 minutes

const stmts = {
  insert: db.prepare(`
    INSERT OR REPLACE INTO analyses
      (id, type, window_key, prompt, result, model, created_at)
    VALUES
      (@id, @type, @windowKey, @prompt, @result, @model, @createdAt)
  `),

  findById: db.prepare(`
    SELECT id, type, window_key AS windowKey, prompt, result, model, created_at AS createdAt
    FROM analyses
    WHERE id = ?
  `),

  findRecent: db.prepare(`
    SELECT id, type, window_key AS windowKey, prompt, result, model, created_at AS createdAt
    FROM analyses
    WHERE type = ?
    ORDER BY created_at DESC
    LIMIT ?
  `),

  deleteOld: db.prepare(`
    DELETE FROM analyses
    WHERE created_at < ?
  `),
};

/**
 * Saves an analysis result. Uses INSERT OR REPLACE so re-running the same
 * window_key overwrites the previous result.
 *
 * @param {object} params
 * @param {string} params.type       — overnight | today | weekly | topics | ask
 * @param {string} params.windowKey  — date string or question hash
 * @param {string} params.prompt     — the prompt sent to OpenAI
 * @param {string} params.result     — the analysis text returned
 * @param {string} params.model      — model name used
 */
export function saveAnalysis({ type, windowKey, prompt, result, model }) {
  const id = `${type}:${windowKey}`;
  stmts.insert.run({
    id,
    type,
    windowKey,
    prompt,
    result,
    model,
    createdAt: new Date().toISOString(),
  });
  return id;
}

/**
 * Returns a cached analysis if it exists and is within TTL.
 *
 * @param {string} type
 * @param {string} windowKey
 * @returns {object|null}
 */
export function getCachedAnalysis(type, windowKey) {
  const id  = `${type}:${windowKey}`;
  const row = stmts.findById.get(id);
  if (!row) return null;

  const age = Date.now() - new Date(row.createdAt).getTime();
  if (age > CACHE_TTL_MS) return null;

  return row;
}

/**
 * Returns the N most recent analyses of a given type.
 *
 * @param {string} type
 * @param {number} [limit=10]
 * @returns {object[]}
 */
export function getRecentAnalyses(type, limit = 10) {
  return stmts.findRecent.all(type, limit);
}

/**
 * Deletes all cached analyses. Used when settings change (e.g. language).
 */
export function clearAllAnalyses() {
  return db.prepare('DELETE FROM analyses').run().changes;
}

/**
 * Deletes analyses older than the cache TTL. Call periodically to keep the
 * table small. (Milestone 6 will add a scheduled job for this.)
 */
export function pruneOldAnalyses() {
  const cutoff = new Date(Date.now() - CACHE_TTL_MS).toISOString();
  const result = stmts.deleteOld.run(cutoff);
  return result.changes;
}
