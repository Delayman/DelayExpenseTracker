import { parseScbText, round2 } from './scb.js';
import { CATEGORIES, UNCATEGORIZED } from './categories.js';
import { getSettings } from './settings.js';
import { lineEnabled, pushMessages, replyMessages, categoryQuestion, textMessage, fmtMoney, fmtTime } from './line.js';

const HOUR = 60 * 60 * 1000;
const MATCH_WINDOW = 12 * HOUR; // a manual entry within ±12h with the same amount is treated as the same tx
const MIN_HITS_TO_GUESS = 2;    // only auto-categorise amounts you've used at least twice

/**
 * Import SCB Connect alerts from OCR text.
 * Returns a summary; sends LINE messages in the background.
 */
export async function ingestScb(env, ctx, text) {
  const cards = parseScbText(text);
  const result = { found: cards.length, added: [], duplicates: 0, matched: 0, skippedOld: 0, warnings: [] };
  const importFrom = env.IMPORT_FROM ? Date.parse(env.IMPORT_FROM) : NaN;

  for (const card of cards) {
    // 0. Before the start date? That period was logged by hand in v1.0 — leave it alone.
    if (!isNaN(importFrom) && Date.parse(card.bankTime) < importFrom) {
      result.skippedOld++;
      continue;
    }

    // 1. Already imported? (same bank time, type, amount; balance equal or unknown)
    const { results: same } = await env.DB
      .prepare('SELECT id, balance FROM transactions WHERE bank_time = ?1 AND type = ?2 AND amount = ?3')
      .bind(card.bankTime, card.type, card.amount).all();
    const dup = same.find(r => r.balance == null || card.balance == null || round2(r.balance) === card.balance);
    if (dup) {
      if (dup.balance == null && card.balance != null) {
        await env.DB.prepare('UPDATE transactions SET balance = ?1 WHERE id = ?2').bind(card.balance, dup.id).run();
      }
      result.duplicates++;
      continue;
    }

    // 2. Did you already log it by hand? Then just attach the bank info.
    const t = Date.parse(card.bankTime);
    const manual = await env.DB
      .prepare(`SELECT id FROM transactions
                WHERE source = 'manual' AND bank_time IS NULL AND type = ?1 AND amount = ?2
                  AND timestamp BETWEEN ?3 AND ?4
                ORDER BY ABS(julianday(timestamp) - julianday(?5)) LIMIT 1`)
      .bind(card.type, card.amount, new Date(t - MATCH_WINDOW).toISOString(), new Date(t + MATCH_WINDOW).toISOString(), card.bankTime)
      .first();
    if (manual) {
      await env.DB.prepare('UPDATE transactions SET bank_time = ?1, balance = ?2 WHERE id = ?3')
        .bind(card.bankTime, card.balance, manual.id).run();
      result.matched++;
      continue;
    }

    // 3. New: guess the category from your history of the same amount.
    const guess = await guessCategory(env, card.type, card.amount);
    const tx = {
      id: crypto.randomUUID(),
      timestamp: card.bankTime,
      type: card.type,
      category: guess || UNCATEGORIZED,
      amount: card.amount,
      note: '',
      source: 'scb',
      status: guess ? 'confirmed' : 'pending',
      balance: card.balance,
      bank_time: card.bankTime,
    };
    await env.DB
      .prepare(`INSERT INTO transactions (id, timestamp, type, category, amount, note, source, status, balance, bank_time)
                VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)`)
      .bind(tx.id, tx.timestamp, tx.type, tx.category, tx.amount, tx.note, tx.source, tx.status, tx.balance, tx.bank_time)
      .run();
    result.added.push(tx);
  }

  result.warnings = await checkBalanceGaps(env);
  result.message = summaryText(result);

  if (lineEnabled(env) && result.added.length > 0 && (await getSettings(env)).lineNotify) {
    ctx.waitUntil(notifyImport(env, result).catch(err => console.error('LINE import notify failed', err)));
  }
  return result;
}

async function guessCategory(env, type, amount) {
  const row = await env.DB
    .prepare(`SELECT category, COUNT(*) AS hits FROM transactions
              WHERE status = 'confirmed' AND type = ?1 AND amount = ?2 AND category != ?3
              GROUP BY category ORDER BY hits DESC, MAX(timestamp) DESC LIMIT 1`)
    .bind(type, amount, UNCATEGORIZED).first();
  return row && row.hits >= MIN_HITS_TO_GUESS ? row.category : null;
}

/**
 * Each bank alert shows the balance after it; consecutive balances must add up.
 * A gap means a missing alert OR a misread number. When the reported balance is the
 * expected one with a single digit changed (OCR read 7 as 1, etc.) we suggest the fix.
 */
export async function checkBalanceGaps(env, days = 60) {
  const since = new Date(Math.max(Date.now() - days * 24 * HOUR, Date.parse(env.IMPORT_FROM || '') || 0)).toISOString();
  const { results } = await env.DB
    .prepare(`SELECT id, type, amount, balance, bank_time FROM transactions
              WHERE balance IS NOT NULL AND bank_time >= ?1 ORDER BY bank_time, rowid`)
    .bind(since).all();
  const gaps = [];
  for (let i = 1; i < results.length; i++) {
    const prev = results[i - 1], cur = results[i];
    const expected = round2(prev.balance + (cur.type === 'INCOME' ? cur.amount : -cur.amount));
    const diff = round2(cur.balance - expected);
    if (Math.abs(diff) >= 0.01) {
      // Which side looks misread? Later balance one digit off from what the earlier implies…
      let fix = null;
      if (oneDigitApart(expected, cur.balance)) {
        fix = { id: cur.id, at: cur.bank_time, reported: cur.balance, expected };
      } else {
        // …or earlier balance one digit off from what the later implies.
        const before = round2(cur.balance - (cur.type === 'INCOME' ? cur.amount : -cur.amount));
        if (oneDigitApart(before, prev.balance)) fix = { id: prev.id, at: prev.bank_time, reported: prev.balance, expected: before };
      }
      gaps.push({ from: prev.bank_time, to: cur.bank_time, fromId: prev.id, toId: cur.id, missing: diff, fix });
    }
  }
  return gaps;
}

/** True when two amounts print the same except for exactly one digit (e.g. 7,021.39 vs 1,021.39). */
export function oneDigitApart(a, b) {
  const x = Number(a).toFixed(2), y = Number(b).toFixed(2);
  if (x.length !== y.length) return false;
  let diffs = 0;
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) diffs++;
  return diffs === 1;
}

function summaryText(r) {
  const parts = [`✅ เพิ่ม ${r.added.length}`];
  if (r.duplicates) parts.push(`ซ้ำ ${r.duplicates}`);
  if (r.matched) parts.push(`จับคู่กับที่บันทึกเอง ${r.matched}`);
  if (r.skippedOld) parts.push(`ข้ามรายการเก่า ${r.skippedOld}`);
  let msg = r.found === 0 ? '⚠️ ไม่พบรายการ SCB ในภาพนี้' : parts.join(' · ');
  const pending = r.added.filter(t => t.status === 'pending').length;
  if (pending) msg += `\n🏷️ รอระบุหมวด ${pending} รายการ (ดูใน LINE)`;
  for (const g of r.warnings.slice(-3)) {
    msg += g.fix
      ? `\n⚠️ ยอดหลังรายการ ${fmtTime(g.fix.at)} อาจอ่านเลขผิด: ${fmtMoney(g.fix.reported)} → น่าจะเป็น ${fmtMoney(g.fix.expected)} (แก้ได้ในแอป)`
      : `\n⚠️ ยอดไม่ตรง ${g.missing > 0 ? '+' : ''}${fmtMoney(g.missing)} บาท ระหว่าง ${fmtTime(g.from)} – ${fmtTime(g.to)} (อาจขาดรายการ หรืออ่านเลขผิด)`;
  }
  return msg;
}

async function notifyImport(env, result) {
  const messages = [];
  const guessed = result.added.filter(t => t.status === 'confirmed');
  if (guessed.length) {
    messages.push(textMessage(
      '🤖 บันทึกอัตโนมัติ\n' +
      guessed.map(t => `${t.type === 'INCOME' ? '+' : '-'}${fmtMoney(t.amount)} → ${t.category}`).join('\n') +
      '\n(แก้ไขได้ในแอป)'
    ));
  }
  const next = await nextPending(env);
  if (next) messages.push(categoryQuestion(next.tx, next.remaining));
  if (messages.length) await pushMessages(env, messages);
}

/** Oldest pending tx (optionally after a given time), plus how many others are waiting. */
export async function nextPending(env, afterTime = null) {
  const tx = await env.DB
    .prepare(`SELECT * FROM transactions WHERE status = 'pending' ${afterTime ? 'AND timestamp > ?1' : ''}
              ORDER BY timestamp LIMIT 1`)
    .bind(...(afterTime ? [afterTime] : [])).first();
  if (!tx) return null;
  const { n } = await env.DB.prepare(`SELECT COUNT(*) AS n FROM transactions WHERE status = 'pending'`).first();
  return { tx, remaining: n - 1 };
}

const NOTE_WINDOW = 15 * 60 * 1000; // after picking a category, a typed message within 15 min becomes its note

async function setNoteTarget(env, txId) {
  await env.DB
    .prepare(`INSERT INTO bot_state (key, value, updated_at) VALUES ('note_target', ?1, ?2)
              ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
    .bind(txId, new Date().toISOString()).run();
}

async function takeNoteTarget(env) {
  const row = await env.DB.prepare(`SELECT value, updated_at FROM bot_state WHERE key = 'note_target'`).first();
  if (!row) return null;
  await env.DB.prepare(`DELETE FROM bot_state WHERE key = 'note_target'`).run();
  return Date.now() - Date.parse(row.updated_at) <= NOTE_WINDOW ? row.value : null;
}

/** Typed text: becomes the note of the item you just categorised. */
async function handleText(env, ev) {
  const text = String(ev.message.text || '').trim().slice(0, 500);
  const targetId = await takeNoteTarget(env);
  const tx = targetId ? await env.DB.prepare('SELECT * FROM transactions WHERE id = ?1').bind(targetId).first() : null;
  const messages = [];

  if (tx && text) {
    await env.DB.prepare('UPDATE transactions SET note = ?1 WHERE id = ?2').bind(text, tx.id).run();
    messages.push(textMessage(`📝 ${fmtMoney(tx.amount)} บาท (${tx.category})\nโน้ต: ${text}`));
  } else {
    messages.push(textMessage('📝 พิมพ์โน้ตได้หลังจากเลือกหมวด (ภายใน 15 นาที)\nหรือแก้ไขรายการได้ในแอป'));
  }
  const next = await nextPending(env);
  if (next) messages.push(categoryQuestion(next.tx, next.remaining));
  await replyMessages(env, ev.replyToken, messages);
}

/** LINE webhook events: category buttons (postback) and typed notes (text). */
export async function handleLineEvents(env, events) {
  for (const ev of events) {
    if (!ev.replyToken) continue;
    if (ev.source?.userId && env.LINE_USER_ID && ev.source.userId !== env.LINE_USER_ID) continue; // only you
    if (ev.type === 'message' && ev.message?.type === 'text') { await handleText(env, ev); continue; }
    if (ev.type !== 'postback') continue;

    const p = new URLSearchParams(ev.postback.data);
    const tx = await env.DB.prepare('SELECT * FROM transactions WHERE id = ?1').bind(p.get('id') || '').first();
    const messages = [];

    if (!tx) {
      messages.push(textMessage('ไม่พบรายการนี้แล้ว (อาจถูกลบ)'));
    } else if (p.get('a') === 'cat') {
      const category = CATEGORIES[tx.type]?.[Number(p.get('c'))];
      if (category) {
        await env.DB.prepare(`UPDATE transactions SET category = ?1, status = 'confirmed' WHERE id = ?2`)
          .bind(category, tx.id).run();
        await setNoteTarget(env, tx.id);
        messages.push(textMessage(`✅ ${fmtMoney(tx.amount)} บาท → ${category}\n📝 พิมพ์ส่งมาเพื่อใส่โน้ตได้เลย`));
      }
    }

    // Chain: ask about the next pending item (after this one when skipping, to avoid a loop).
    const next = await nextPending(env, p.get('a') === 'skip' && tx ? tx.timestamp : null);
    if (next) messages.push(categoryQuestion(next.tx, next.remaining));
    else if (p.get('a') === 'cat') messages.push(textMessage('🎉 ระบุหมวดครบแล้ว'));

    if (messages.length) await replyMessages(env, ev.replyToken, messages);
  }
}
