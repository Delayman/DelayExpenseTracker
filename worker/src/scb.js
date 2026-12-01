/**
 * Parse text read (by iPhone Live Text / OCR) from SCB Connect LINE alerts.
 *
 * A card looks like:
 *   รายการเงินออก | -800.00 บาท | จากบัญชี X-3755 | รายการ รายการผ่าน INTERNET
 *   วันที่/เวลา 01/12/2026 15:58 | ยอดเงินที่ใช้ได้ 7,021.39 บาท
 * and the notification text looks like:
 *   รายการเงินออก 800.00 บาท จากบัญชี X-3755 วันที่ 01/12/2026 @15:58 ยอดเงินที่ใช้ได้ 7,021.39 บาท
 *
 * One input may contain several cards, and cards cut off at the top/bottom of a
 * screenshot. Only cards with at least a type, an amount and a date/time are returned.
 */

const TOKEN_RE = new RegExp(
  [
    '(?<heading>เงินเข้า|เงินออก)',
    '(?<date>(?<d>\\d{1,2})\\s*/\\s*(?<m>\\d{1,2})\\s*/\\s*(?<y>\\d{4})\\s*@?\\s*(?<hh>\\d{1,2})\\s*[:.]\\s*(?<mm>\\d{2}))',
    '(?<acct>X\\s*-\\s*\\d{4})',
    '(?<amount>(?<sign>[+\\-−–])?\\s*(?<num>\\d{1,3}(?:,\\d{3})+|\\d+)\\.(?<dec>\\d{2}))',
  ].join('|'),
  'g'
);

export function parseScbText(text) {
  const tokens = tokenize(String(text || ''));
  const sequential = parseSequential(tokens);
  const zipped = parseZipped(tokens);
  // Live Text sometimes reads a whole column before the next one; if pairing by
  // position finds more complete cards, trust that instead.
  return zipped.length > sequential.length ? zipped : sequential;
}

function tokenize(text) {
  const out = [];
  for (const m of text.matchAll(TOKEN_RE)) {
    const g = m.groups;
    if (g.heading) out.push({ kind: 'heading', type: g.heading === 'เงินเข้า' ? 'INCOME' : 'EXPENSE' });
    else if (g.date) {
      const iso = toIso(g.d, g.m, g.y, g.hh, g.mm);
      if (iso) out.push({ kind: 'date', iso });
    } else if (g.acct) out.push({ kind: 'acct', acct: g.acct.replace(/\s/g, '') });
    else if (g.amount) {
      const value = Number(g.num.replace(/,/g, '') + '.' + g.dec);
      const sign = g.sign ? (g.sign === '+' ? 1 : -1) : 0;
      out.push({ kind: 'amount', value, sign });
    }
  }
  return out;
}

// Walk tokens in reading order: heading/signed amount opens a card, then date and balance fill it.
function parseSequential(tokens) {
  const cards = [];
  let cur = null;
  const flush = () => {
    if (cur && cur.type && cur.amount != null && cur.bankTime) cards.push(finish(cur));
    cur = null;
  };
  for (const t of tokens) {
    if (t.kind === 'heading') {
      flush();
      cur = { type: t.type };
    } else if (t.kind === 'amount') {
      if (t.sign !== 0) {
        if (!cur || cur.amount != null) { flush(); cur = {}; }
        cur.amount = t.value;
        cur.type = t.sign > 0 ? 'INCOME' : 'EXPENSE';
      } else if (cur && cur.type && cur.amount == null && !cur.bankTime) {
        cur.amount = t.value; // sign lost by OCR, heading gives the direction
      } else if (cur && cur.amount != null && cur.balance == null) {
        cur.balance = t.value;
      }
    } else if (t.kind === 'date') {
      if (cur && cur.amount != null && !cur.bankTime) cur.bankTime = t.iso;
    } else if (t.kind === 'acct') {
      if (cur && !cur.account) cur.account = t.acct;
    }
  }
  flush();
  return cards;
}

// Fallback: collect transaction amounts, dates and balances separately and pair them by order.
function parseZipped(tokens) {
  const txs = [], dates = [], balances = [];
  let pendingHeading = null;
  for (const t of tokens) {
    if (t.kind === 'heading') pendingHeading = t.type;
    else if (t.kind === 'date') dates.push(t.iso);
    else if (t.kind === 'amount') {
      if (t.sign !== 0) { txs.push({ type: t.sign > 0 ? 'INCOME' : 'EXPENSE', amount: t.value }); pendingHeading = null; }
      else if (pendingHeading) { txs.push({ type: pendingHeading, amount: t.value }); pendingHeading = null; }
      else balances.push(t.value);
    }
  }
  if (txs.length === 0 || txs.length !== dates.length) return [];
  return txs.map((tx, i) => finish({
    ...tx,
    bankTime: dates[i],
    balance: balances.length === txs.length ? balances[i] : undefined,
  }));
}

function finish(c) {
  return {
    type: c.type,
    amount: round2(c.amount),
    bankTime: c.bankTime,
    balance: c.balance != null ? round2(c.balance) : null,
    account: c.account || null,
  };
}

function toIso(d, m, y, hh, mm) {
  let year = +y;
  if (year > 2400) year -= 543; // Buddhist era
  const day = +d, month = +m, hour = +hh, minute = +mm;
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null;
  const p = n => String(n).padStart(2, '0');
  const date = new Date(`${year}-${p(month)}-${p(day)}T${p(hour)}:${p(minute)}:00+07:00`);
  return isNaN(date) ? null : date.toISOString();
}

export function round2(n) {
  return Math.round(Number(n) * 100) / 100;
}
