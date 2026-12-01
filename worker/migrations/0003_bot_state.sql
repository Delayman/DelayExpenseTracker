-- Small key/value store for the LINE bot (e.g. which transaction the next typed message is a note for).
-- Run once:
--   npx wrangler d1 execute expense-tracker --remote --file=migrations/0003_bot_state.sql

CREATE TABLE IF NOT EXISTS bot_state (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
