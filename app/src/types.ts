export type TxType = 'INCOME' | 'EXPENSE';

export interface Tx {
  id: string;
  timestamp: string;            // ISO (UTC)
  type: TxType;
  category: string;             // stored with emoji prefix, e.g. "🍔 อาหาร/เครื่องดื่ม" (shared with v1 + LINE bot)
  amount: number;
  note: string;
  source?: 'manual' | 'scb';
  status?: 'confirmed' | 'pending';
  balance?: number | null;      // balance after this tx, from the SCB alert
  bank_time?: string | null;
}

export interface Settings {
  dailyLimit: number;
  lineNotify: boolean;
}

export interface BalanceGap {
  from: string;
  to: string;
  fromId: string;
  toId: string;
  missing: number;        // later balance − what the earlier one implies
  /** Set when one side is a single digit away from fitting (likely OCR misread). */
  fix: { id: string; at: string; reported: number; expected: number } | null;
}

declare global {
  const __APP_VERSION__: string;
}
