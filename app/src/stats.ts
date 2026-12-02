import { FRIVOLOUS, UNCATEGORIZED } from './categories';
import { bkk, dayKey, daysInMonth, monthKey } from './format';
import type { Tx } from './types';

export function inMonth(txs: Tx[], key: string): Tx[] {
  return txs.filter(t => monthKey(t.timestamp) === key);
}

export function totals(txs: Tx[]) {
  let income = 0, expense = 0;
  for (const t of txs) t.type === 'INCOME' ? (income += t.amount) : (expense += t.amount);
  return { income, expense, net: income - expense };
}

export function pending(txs: Tx[]): Tx[] {
  return txs.filter(t => t.status === 'pending' || t.category === UNCATEGORIZED)
    .sort((a, b) => a.timestamp.localeCompare(b.timestamp));
}

/** Latest bank balance seen in an SCB alert. */
export function latestBalance(txs: Tx[]): { balance: number; at: string } | null {
  let best: Tx | null = null;
  for (const t of txs) {
    if (t.balance == null || !t.bank_time) continue;
    if (!best || t.bank_time > (best.bank_time as string)) best = t;
  }
  return best ? { balance: best.balance as number, at: best.bank_time as string } : null;
}

/** Days since the last "frivolous" expense (same rule as v1). */
export function streakDays(txs: Tx[]): number {
  const toDay = (iso: string) => { const b = bkk(iso); return Date.UTC(b.y, b.m - 1, b.d); };
  const today = toDay(new Date().toISOString());
  const last = txs.find(t => t.type === 'EXPENSE' && FRIVOLOUS.has(t.category));
  if (last) return Math.max(0, Math.floor((today - toDay(last.timestamp)) / 864e5));
  if (txs.length) return Math.max(0, Math.floor((today - toDay(txs[txs.length - 1].timestamp)) / 864e5));
  return 0;
}

export function byCategory(txs: Tx[], type: 'INCOME' | 'EXPENSE') {
  const map = new Map<string, number>();
  for (const t of txs) if (t.type === type) map.set(t.category, (map.get(t.category) || 0) + t.amount);
  const total = [...map.values()].reduce((a, b) => a + b, 0);
  return [...map.entries()]
    .map(([category, amount]) => ({ category, amount, share: total ? amount / total : 0 }))
    .sort((a, b) => b.amount - a.amount);
}

/** Expense per day of the month: index 0 = day 1. */
export function dailyExpense(txs: Tx[], key: string): number[] {
  const days = new Array(daysInMonth(key)).fill(0);
  for (const t of txs) {
    if (t.type !== 'EXPENSE' || monthKey(t.timestamp) !== key) continue;
    days[bkk(t.timestamp).d - 1] += t.amount;
  }
  return days;
}

/** How many days of this month have passed (whole month for past months). */
export function elapsedDays(key: string): number {
  const now = monthKey(new Date());
  if (key < now) return daysInMonth(key);
  if (key > now) return 0;
  return bkk(new Date()).d;
}

export function groupByDay(txs: Tx[]): { day: string; items: Tx[]; net: number }[] {
  const groups: { day: string; items: Tx[]; net: number }[] = [];
  for (const t of txs) {
    const day = dayKey(t.timestamp);
    let g = groups[groups.length - 1];
    if (!g || g.day !== day) { g = { day, items: [], net: 0 }; groups.push(g); }
    g.items.push(t);
    g.net += t.type === 'INCOME' ? t.amount : -t.amount;
  }
  return groups;
}

export function toCsv(txs: Tx[]): string {
  const esc = (v: unknown) => {
    const s = String(v ?? '');
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const rows = [['Timestamp', 'Type', 'Category', 'Amount', 'Note', 'Source', 'Balance']];
  for (const t of [...txs].sort((a, b) => a.timestamp.localeCompare(b.timestamp))) {
    rows.push([t.timestamp, t.type, t.category, t.amount.toFixed(2), t.note, t.source || 'manual', t.balance == null ? '' : t.balance.toFixed(2)]);
  }
  return '﻿' + rows.map(r => r.map(esc).join(',')).join('\n');
}
