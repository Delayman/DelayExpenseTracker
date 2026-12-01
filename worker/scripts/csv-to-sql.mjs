#!/usr/bin/env node
/**
 * Convert the CSV exported from the old Google Sheet into SQL for D1.
 *
 * Usage:
 *   node scripts/csv-to-sql.mjs <export.csv> [out.sql] [--dmy | --mdy]
 *   npx wrangler d1 execute expense-tracker --remote --file=out.sql
 *
 * - Columns are matched by header name (timestamp/date/time, type, category, amount, note),
 *   case-insensitive, Thai headers included. Without a recognisable header row, the order
 *   timestamp, type, category, amount, note is assumed (the order the old app sent them in).
 * - Dates that aren't ISO are read as day/month/year (Thai Sheets default). Pass --mdy for US.
 * - Buddhist-era years (e.g. 2569) are converted to AD automatically.
 * - Dates without a timezone are treated as Asia/Bangkok (UTC+7).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';

const args = process.argv.slice(2);
const flags = new Set(args.filter(a => a.startsWith('--')));
const [input, output = 'import.sql'] = args.filter(a => !a.startsWith('--'));
if (!input) {
  console.error('Usage: node scripts/csv-to-sql.mjs <export.csv> [out.sql] [--dmy | --mdy]');
  process.exit(1);
}
const MDY = flags.has('--mdy');

const HEADER_ALIASES = {
  timestamp: ['timestamp', 'date', 'datetime', 'time', 'วันที่', 'เวลา', 'วันเวลา'],
  type: ['type', 'ประเภท'],
  category: ['category', 'หมวดหมู่', 'หมวด'],
  amount: ['amount', 'จำนวนเงิน', 'จำนวน', 'ยอด'],
  note: ['note', 'notes', 'memo', 'หมายเหตุ'],
};

const rows = parseCsv(readFileSync(input, 'utf8').replace(/^﻿/, ''));
if (rows.length === 0) fail('CSV is empty');

let cols = detectColumns(rows[0]);
let dataRows = rows.slice(1);
if (!cols) {
  console.warn('No header row recognised, assuming: timestamp, type, category, amount, note');
  cols = { timestamp: 0, type: 1, category: 2, amount: 3, note: 4 };
  dataRows = rows;
}

const statements = [];
const skipped = [];
dataRows.forEach((r, i) => {
  if (r.every(c => c.trim() === '')) return;
  const line = i + (dataRows === rows ? 1 : 2);
  try {
    const type = normaliseType(r[cols.type]);
    const amount = Number(String(r[cols.amount] ?? '').replace(/[,\s฿]/g, ''));
    if (!Number.isFinite(amount)) throw new Error(`bad amount "${r[cols.amount]}"`);
    const category = String(r[cols.category] ?? '').trim();
    if (!category) throw new Error('empty category');
    const note = cols.note != null ? String(r[cols.note] ?? '').trim() : '';
    const timestamp = parseDate(r[cols.timestamp]);
    statements.push(
      `INSERT INTO transactions (id, timestamp, type, category, amount, note) VALUES ` +
      `(${q(randomUUID())}, ${q(timestamp)}, ${q(type)}, ${q(category)}, ${Math.abs(amount)}, ${q(note)});`
    );
  } catch (e) {
    skipped.push(`line ${line}: ${e.message}`);
  }
});

writeFileSync(output, statements.join('\n') + '\n', 'utf8');
console.log(`Wrote ${statements.length} rows to ${output}`);
if (skipped.length) {
  console.warn(`Skipped ${skipped.length} rows:`);
  skipped.forEach(s => console.warn('  ' + s));
}

// ---------------------------------------------------------------- helpers

function detectColumns(header) {
  const norm = header.map(h => h.trim().toLowerCase());
  const found = {};
  for (const [key, aliases] of Object.entries(HEADER_ALIASES)) {
    const idx = norm.findIndex(h => aliases.includes(h));
    if (idx !== -1) found[key] = idx;
  }
  const required = ['timestamp', 'type', 'category', 'amount'];
  return required.every(k => k in found) ? found : null;
}

function normaliseType(v) {
  const s = String(v ?? '').trim().toUpperCase();
  if (['INCOME', 'รายรับ'].includes(s)) return 'INCOME';
  if (['EXPENSE', 'รายจ่าย'].includes(s)) return 'EXPENSE';
  throw new Error(`unknown type "${v}"`);
}

function parseDate(v) {
  const s = String(v ?? '').trim();
  if (!s) throw new Error('empty timestamp');

  // ISO 8601 (what the old app sent): 2026-12-01T14:33:00.000Z
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const d = new Date(/[zZ]|[+-]\d{2}:?\d{2}$/.test(s) ? s : s.replace(' ', 'T') + '+07:00');
    if (!isNaN(d)) return d.toISOString();
  }

  // d/m/yyyy [H:mm[:ss]]  (or m/d/yyyy with --mdy)
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})(?:[ T,]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?$/);
  if (m) {
    let [, a, b, y, hh = '0', mm = '0', ss = '0'] = m;
    let day = +a, month = +b;
    if (MDY) [day, month] = [month, day];
    let year = +y;
    if (year > 2400) year -= 543; // Buddhist era -> AD
    const iso = `${year}-${pad(month)}-${pad(day)}T${pad(hh)}:${pad(mm)}:${pad(ss)}+07:00`;
    const d = new Date(iso);
    if (!isNaN(d) && month >= 1 && month <= 12 && day >= 1 && day <= 31) return d.toISOString();
  }

  throw new Error(`unrecognised date "${s}"`);
}

function pad(n) { return String(n).padStart(2, '0'); }
function q(s) { return `'${String(s).replace(/'/g, "''")}'`; }
function fail(msg) { console.error(msg); process.exit(1); }

// Minimal RFC 4180 CSV parser (handles quotes, escaped quotes, newlines in fields).
function parseCsv(text) {
  const out = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') inQuotes = false;
      else field += c;
    } else if (c === '"') inQuotes = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); out.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); out.push(row); }
  return out;
}
