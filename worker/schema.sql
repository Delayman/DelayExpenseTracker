-- D1 schema for ExpenseTracker (fresh install = this file; existing DB = run migrations/ in order)
-- Apply with:  npx wrangler d1 execute expense-tracker --remote --file=schema.sql

CREATE TABLE IF NOT EXISTS transactions (
  id          TEXT PRIMARY KEY,                                   -- UUID
  timestamp   TEXT NOT NULL,                                      -- ISO 8601 (UTC)
  type        TEXT NOT NULL CHECK (type IN ('INCOME', 'EXPENSE')),
  category    TEXT NOT NULL,
  amount      REAL NOT NULL CHECK (amount >= 0),
  note        TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  source      TEXT NOT NULL DEFAULT 'manual',                     -- 'manual' | 'scb'
  status      TEXT NOT NULL DEFAULT 'confirmed',                  -- 'confirmed' | 'pending'
  balance     REAL,                                               -- balance after tx (from bank alert)
  bank_time   TEXT                                                -- time on the bank alert (ISO)
);

CREATE TABLE IF NOT EXISTS bot_state (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_transactions_timestamp ON transactions (timestamp DESC);
CREATE INDEX IF NOT EXISTS idx_transactions_bank_time ON transactions (bank_time);
CREATE INDEX IF NOT EXISTS idx_transactions_status    ON transactions (status);
