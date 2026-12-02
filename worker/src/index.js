/**
 * ExpenseTracker API — Cloudflare Worker + D1
 *
 * Routes (all require header  Authorization: Bearer <PIN>):
 *   GET    /api/transactions        -> list, newest first
 *   POST   /api/transactions        -> create  { id?, timestamp, type, category, amount, note }
 *   DELETE /api/transactions/:id    -> delete one
 *   POST   /api/ingest/scb          -> import SCB Connect alerts from OCR text  { text }
 *   GET    /api/balance-check       -> gaps where bank balances don't add up
 *   GET    /api/settings            -> { dailyLimit, lineNotify }
 *   PUT    /api/settings            -> save any of those keys
 *
 * Public (signed by LINE instead of PIN):
 *   POST   /line/webhook            -> category quick-reply buttons
 *
 * Every response is JSON in the same shape the old Apps Script returned:
 *   { status: 'success', data?: ... }  |  { status: 'error', message: '...' }
 */

import { ingestScb, checkBalanceGaps, handleLineEvents } from './ingest.js';
import { verifySignature } from './line.js';
import { getSettings, saveSettings } from './settings.js';

const TYPES = new Set(['INCOME', 'EXPENSE']);
const UUID_RE = /^[0-9a-f-]{8,64}$/i;

export default {
  async fetch(request, env, ctx) {
    const cors = corsHeaders(request, env);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: cors });
    }

    try {
      const url = new URL(request.url);
      const path = url.pathname.replace(/\/+$/, '');

      if (path === '/api/health') return json({ status: 'success' }, 200, cors);

      if (path === '/line/webhook' && request.method === 'POST') {
        const raw = await request.text();
        if (!(await verifySignature(env, raw, request.headers.get('x-line-signature')))) {
          return json({ status: 'error', message: 'Bad signature' }, 401, {});
        }
        const { events = [] } = JSON.parse(raw || '{}');
        ctx.waitUntil(handleLineEvents(env, events).catch(err => console.error('LINE webhook failed', err)));
        return json({ status: 'success' }, 200, {});
      }

      if (!(await isAuthorized(request, env))) {
        return json({ status: 'error', message: 'Unauthorized' }, 401, cors);
      }

      if (path === '/api/ingest/scb' && request.method === 'POST') {
        const { text, received } = await readIngestText(request);
        if (!text.trim()) throw new HttpError(400, `text is empty (received: ${received})`);
        if (text.length > 50000) throw new HttpError(400, 'text is too long');
        const result = await ingestScb(env, ctx, text);
        return json({ status: 'success', message: result.message, data: result }, 200, cors);
      }

      if (path === '/api/balance-check' && request.method === 'GET') {
        return json({ status: 'success', data: await checkBalanceGaps(env) }, 200, cors);
      }

      if (path === '/api/settings') {
        if (request.method === 'GET') return json({ status: 'success', data: await getSettings(env) }, 200, cors);
        if (request.method === 'PUT') {
          let body;
          try { body = await request.json(); } catch { throw new HttpError(400, 'Body must be JSON'); }
          try {
            return json({ status: 'success', data: await saveSettings(env, body) }, 200, cors);
          } catch (e) {
            throw new HttpError(e.status || 500, e.message);
          }
        }
      }

      if (path === '/api/transactions') {
        if (request.method === 'GET') return json(await listTransactions(env), 200, cors);
        if (request.method === 'POST') return json(await createTransaction(request, env, ctx), 201, cors);
      }

      const m = path.match(/^\/api\/transactions\/([^/]+)$/);
      if (m && request.method === 'DELETE') {
        return json(await deleteTransaction(decodeURIComponent(m[1]), env), 200, cors);
      }
      if (m && request.method === 'PATCH') {
        return json(await updateTransaction(decodeURIComponent(m[1]), request, env), 200, cors);
      }

      return json({ status: 'error', message: 'Not found' }, 404, cors);
    } catch (err) {
      const status = err instanceof HttpError ? err.status : 500;
      const message = err instanceof HttpError ? err.message : 'Internal error';
      if (status === 500) console.error(err);
      return json({ status: 'error', message }, status, cors);
    }
  },
};

// ---------------------------------------------------------------- handlers

async function listTransactions(env) {
  const { results } = await env.DB
    .prepare('SELECT id, timestamp, type, category, amount, note, source, status, balance, bank_time FROM transactions ORDER BY timestamp DESC')
    .all();
  return { status: 'success', data: results };
}

async function createTransaction(request, env, ctx) {
  let body;
  try {
    body = await request.json();
  } catch {
    throw new HttpError(400, 'Body must be JSON');
  }

  const tx = validateTx(body);
  tx.source = 'manual';
  tx.status = 'confirmed';

  await env.DB
    .prepare('INSERT INTO transactions (id, timestamp, type, category, amount, note) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(tx.id, tx.timestamp, tx.type, tx.category, tx.amount, tx.note)
    .run();

  // Fire-and-forget: the user gets "saved" immediately, LINE push happens in the background.
  if (env.LINE_CHANNEL_ACCESS_TOKEN && env.LINE_USER_ID) {
    ctx.waitUntil(
      getSettings(env)
        .then(settings => settings.lineNotify ? notifyLine(env, tx, settings.dailyLimit) : null)
        .catch(err => console.error('LINE push failed', err))
    );
  }

  return { status: 'success', data: tx };
}

// Edit category / note / amount / type. Setting a category also confirms a pending bank import.
async function updateTransaction(id, request, env) {
  if (!UUID_RE.test(id)) throw new HttpError(400, 'Invalid id');
  const existing = await env.DB.prepare('SELECT * FROM transactions WHERE id = ?1').bind(id).first();
  if (!existing) throw new HttpError(404, 'Transaction not found');
  let body;
  try { body = await request.json(); } catch { throw new HttpError(400, 'Body must be JSON'); }
  const merged = validateTx({ ...existing, ...body, id });
  const status = body.category ? 'confirmed' : existing.status;
  // Bank balance after this tx: editable to fix an OCR misread (null clears it).
  let balance = existing.balance;
  if ('balance' in body) {
    if (body.balance === null) balance = null;
    else {
      balance = Math.round(Number(body.balance) * 100) / 100;
      if (!Number.isFinite(balance) || Math.abs(balance) > 1e12) throw new HttpError(400, 'balance must be a number');
    }
  }
  await env.DB
    .prepare('UPDATE transactions SET timestamp = ?1, type = ?2, category = ?3, amount = ?4, note = ?5, status = ?6, balance = ?7 WHERE id = ?8')
    .bind(merged.timestamp, merged.type, merged.category, merged.amount, merged.note, status, balance, id)
    .run();
  return { status: 'success', data: { ...existing, ...merged, status, balance } };
}

async function deleteTransaction(id, env) {
  if (!UUID_RE.test(id)) throw new HttpError(400, 'Invalid id');
  const res = await env.DB.prepare('DELETE FROM transactions WHERE id = ?1').bind(id).run();
  if (!res.meta || res.meta.changes === 0) throw new HttpError(404, 'Transaction not found');
  return { status: 'success' };
}

// ---------------------------------------------------------------- LINE


// Same behaviour as the old Apps Script sendLineMessage():
// only EXPENSE, shows today's total (Bangkok day) and warns at 1,000 บาท.
async function notifyLine(env, tx, dailyLimit = 1000) {
  if (tx.type !== 'EXPENSE') return;

  let text =
    `💸 จ่ายเงิน: ${tx.amount.toLocaleString('th-TH')} บาท\n` +
    `🏷️ หมวดหมู่: ${tx.category}\n` +
    `📝 โน้ต: ${tx.note || '-'}`;

  try {
    const [start, end] = bangkokDayRange(tx.timestamp);
    const row = await env.DB
      .prepare("SELECT COALESCE(SUM(amount), 0) AS total FROM transactions WHERE type = 'EXPENSE' AND timestamp >= ?1 AND timestamp < ?2")
      .bind(start, end)
      .first();
    const dailyTotal = Number(row?.total) || 0;
    text += `\n📊 ยอดจ่ายวันนี้รวม: ${dailyTotal.toLocaleString('th-TH')} บาท`;
    if (dailyLimit > 0 && dailyTotal >= dailyLimit) {
      text += `\n🚨 เตือนสติ: วันนี้คุณใช้เงินเกิน ${dailyLimit.toLocaleString('th-TH')} บาทแล้วนะ! พักก่อนไหม 😅`;
    }
  } catch (err) {
    console.error('Error calculating daily total:', err);
  }

  const res = await fetch('https://api.line.me/v2/bot/message/push', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}`,
    },
    body: JSON.stringify({ to: env.LINE_USER_ID, messages: [{ type: 'text', text }] }),
  });
  if (!res.ok) throw new Error(`LINE ${res.status}: ${await res.text()}`);
}

// ---------------------------------------------------------------- helpers

/**
 * iPhone Shortcuts can send the OCR text in several shapes; accept all of them:
 *   JSON { "text": ... } (any key / capitalisation), form fields, or the raw text as the body.
 * `received` describes what arrived, for troubleshooting.
 */
async function readIngestText(request) {
  const type = request.headers.get('content-type') || '(none)';
  const raw = await request.text();
  const pick = obj => {
    const entries = Object.entries(obj || {});
    const hit = entries.find(([k]) => k.trim().toLowerCase() === 'text') || entries.find(([, v]) => typeof v === 'string' && v.trim());
    return { text: hit ? String(hit[1] ?? '') : '', keys: entries.map(([k, v]) => `"${k}"(${typeof v}, ${String(v ?? '').length} chars)`).join(', ') || 'no fields' };
  };

  if (raw.trim().startsWith('{')) {
    try {
      const { text, keys } = pick(JSON.parse(raw));
      return { text, received: `JSON with ${keys}` };
    } catch { /* not JSON after all */ }
  }
  if (type.includes('form')) {
    const { text, keys } = pick(Object.fromEntries(new URLSearchParams(raw)));
    return { text, received: `form with ${keys}` };
  }
  return { text: raw, received: `raw body, ${raw.length} chars, content-type ${type}` };
}

// [start, end) of the Asia/Bangkok calendar day containing `iso`, as UTC ISO strings.
function bangkokDayRange(iso) {
  const OFFSET = 7 * 60 * 60 * 1000;
  const local = new Date(new Date(iso).getTime() + OFFSET);
  const startUtc = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()) - OFFSET;
  return [new Date(startUtc).toISOString(), new Date(startUtc + 24 * 60 * 60 * 1000).toISOString()];
}

function validateTx(body) {
  const type = String(body.type || '').toUpperCase();
  if (!TYPES.has(type)) throw new HttpError(400, 'type must be INCOME or EXPENSE');

  const amount = Number(body.amount);
  if (!Number.isFinite(amount) || amount < 0) throw new HttpError(400, 'amount must be a non-negative number');

  const category = String(body.category || '').trim();
  if (!category || category.length > 100) throw new HttpError(400, 'category is required (max 100 chars)');

  const note = String(body.note || '').trim();
  if (note.length > 500) throw new HttpError(400, 'note is too long (max 500 chars)');

  const ts = body.timestamp ? new Date(body.timestamp) : new Date();
  if (isNaN(ts)) throw new HttpError(400, 'timestamp is not a valid date');

  const id = body.id ? String(body.id) : crypto.randomUUID();
  if (!UUID_RE.test(id)) throw new HttpError(400, 'Invalid id');

  return { id, timestamp: ts.toISOString(), type, category, amount, note };
}

async function isAuthorized(request, env) {
  if (!env.API_KEY) return false; // fail closed if the secret was never set
  const header = request.headers.get('Authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  return timingSafeEqual(token, env.API_KEY);
}

// Compare SHA-256 digests so the comparison time doesn't leak the PIN length or prefix.
async function timingSafeEqual(a, b) {
  const enc = new TextEncoder();
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', enc.encode(a)),
    crypto.subtle.digest('SHA-256', enc.encode(b)),
  ]);
  const va = new Uint8Array(ha), vb = new Uint8Array(hb);
  let diff = 0;
  for (let i = 0; i < va.length; i++) diff |= va[i] ^ vb[i];
  return diff === 0;
}

function corsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const allowed = String(env.ALLOWED_ORIGINS || '').split(',').map(s => s.trim()).filter(Boolean);
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (allowed.includes(origin) || allowed.includes('*')) headers['Access-Control-Allow-Origin'] = origin || '*';
  return headers;
}

function json(obj, status, extraHeaders) {
  return new Response(JSON.stringify(obj), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...extraHeaders },
  });
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
