/**
 * sourceManager.js
 *
 * Service layer for monitored Telegram sources.
 * Delegates all persistence to sourcesRepo (SQLite via better-sqlite3).
 * The rest of the application imports from here, not from the repo directly,
 * so the persistence layer can be swapped again without touching callers.
 */

import {
  upsertSource,
  deleteSource,
  findSourceById,
  findAllSources,
  incrementMessageCount,
} from '../database/sourcesRepo.js';

/**
 * Adds or refreshes a source.
 *
 * @param {{ id: number|string, title: string, type: string }} params
 * @returns {{ source: object, isNew: boolean }}
 */
export function addSource({ id, title, type }) {
  return upsertSource({ id: String(id), title, type });
}

/**
 * Removes a source and all its collected messages (CASCADE).
 *
 * @param {number|string} chatId
 * @returns {boolean}
 */
export function removeSource(chatId) {
  return deleteSource(String(chatId));
}

/**
 * Returns whether a chat ID is in the monitored sources table.
 *
 * @param {number|string} chatId
 * @returns {boolean}
 */
export function isMonitored(chatId) {
  return !!findSourceById(String(chatId));
}

/**
 * Returns the source record for a chat ID, or undefined.
 *
 * @param {number|string} chatId
 * @returns {object|undefined}
 */
export function getSource(chatId) {
  return findSourceById(String(chatId));
}

/**
 * Returns all source records ordered by when they were added.
 *
 * @returns {object[]}
 */
export function listSources() {
  return findAllSources();
}

/**
 * Increments the message counter for a source.
 *
 * @param {number|string} chatId
 */
export function bumpMessageCount(chatId) {
  incrementMessageCount(String(chatId));
}
