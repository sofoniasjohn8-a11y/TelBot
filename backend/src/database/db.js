/**
 * db.js
 *
 * Opens (or creates) the SQLite database file and runs the schema migrations
 * on every startup. Using WAL journal mode gives better read concurrency and
 * is the standard choice for local SQLite deployments.
 *
 * The database file is stored at:  backend/data/intelligence.db
 * That path is added to .gitignore so it is never committed.
 */

import Database from 'better-sqlite3';
import { resolve, dirname } from 'path';
import { fileURLToPath } from 'url';
import { mkdirSync } from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));

// Resolve database path — use DB_PATH env var if set (for cloud deployments),
// otherwise default to backend/data/intelligence.db
const DATA_DIR = process.env.DB_PATH
  ? dirname(resolve(process.env.DB_PATH))
  : resolve(__dirname, '..', '..', 'data');

const DB_PATH = process.env.DB_PATH
  ? resolve(process.env.DB_PATH)
  : resolve(DATA_DIR, 'intelligence.db');

// Ensure the data directory exists
mkdirSync(DATA_DIR, { recursive: true });

const db = new Database(DB_PATH);

// Performance and safety settings
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

// ─── Schema ───────────────────────────────────────────────────────────────────

db.exec(`
  -- Monitored Telegram sources (groups / channels)
  CREATE TABLE IF NOT EXISTS sources (
    id            TEXT PRIMARY KEY,   -- Telegram chat ID as string
    title         TEXT NOT NULL,
    type          TEXT NOT NULL,      -- group | supergroup | channel | unknown
    added_at      TEXT NOT NULL,      -- ISO-8601
    message_count INTEGER NOT NULL DEFAULT 0
  );

  -- Collected messages from monitored sources
  CREATE TABLE IF NOT EXISTS messages (
    id          TEXT PRIMARY KEY,     -- "<sourceId>:<messageId>"
    source_id   TEXT NOT NULL REFERENCES sources(id) ON DELETE CASCADE,
    source_name TEXT NOT NULL,
    from_id     TEXT,                 -- NULL for anonymous channel posts
    from_name   TEXT,
    text        TEXT NOT NULL,
    date        TEXT NOT NULL,        -- ISO-8601 (Telegram timestamp)
    received_at TEXT NOT NULL         -- ISO-8601 (server receipt time)
  );

  -- Speed up the most common queries
  CREATE INDEX IF NOT EXISTS idx_messages_source_id   ON messages(source_id);
  CREATE INDEX IF NOT EXISTS idx_messages_date        ON messages(date);
  CREATE INDEX IF NOT EXISTS idx_messages_received_at ON messages(received_at);

  -- Cached AI analysis results
  CREATE TABLE IF NOT EXISTS analyses (
    id          TEXT PRIMARY KEY,   -- e.g. "overnight:2026-12-06"
    type        TEXT NOT NULL,      -- overnight | today | weekly | topics | ask
    window_key  TEXT NOT NULL,      -- date or date-range string used as cache key
    prompt      TEXT NOT NULL,      -- the user question (for 'ask' type)
    result      TEXT NOT NULL,      -- the full analysis text from OpenAI
    model       TEXT NOT NULL,      -- model used
    created_at  TEXT NOT NULL       -- ISO-8601
  );

  CREATE INDEX IF NOT EXISTS idx_analyses_type       ON analyses(type);
  CREATE INDEX IF NOT EXISTS idx_analyses_window_key ON analyses(window_key);
  CREATE INDEX IF NOT EXISTS idx_analyses_created_at ON analyses(created_at);

  -- Subscribers who receive scheduled reports
  CREATE TABLE IF NOT EXISTS subscribers (
    chat_id       TEXT PRIMARY KEY,  -- Telegram chat ID
    first_name    TEXT,              -- user's first name
    username      TEXT,              -- Telegram username
    subscribed_at TEXT NOT NULL,     -- ISO-8601
    overnight     INTEGER NOT NULL DEFAULT 1,  -- 1 = enabled
    daily         INTEGER NOT NULL DEFAULT 1,
    weekly        INTEGER NOT NULL DEFAULT 1
  );

  CREATE INDEX IF NOT EXISTS idx_subscribers_subscribed_at ON subscribers(subscribed_at);
`);

console.log(`[db] ✔ Database ready at ${DB_PATH}`);

export default db;
