-- Adds bank-import support. Run once:
--   npx wrangler d1 execute expense-tracker --remote --file=migrations/0002_bank_import.sql

ALTER TABLE transactions ADD COLUMN source    TEXT NOT NULL DEFAULT 'manual';    -- 'manual' | 'scb'
ALTER TABLE transactions ADD COLUMN status    TEXT NOT NULL DEFAULT 'confirmed'; -- 'confirmed' | 'pending'
ALTER TABLE transactions ADD COLUMN balance   REAL;                               -- balance after this tx (from bank alert)
ALTER TABLE transactions ADD COLUMN bank_time TEXT;                               -- time shown on the bank alert (ISO)

CREATE INDEX IF NOT EXISTS idx_transactions_bank_time ON transactions (bank_time);
CREATE INDEX IF NOT EXISTS idx_transactions_status    ON transactions (status);
