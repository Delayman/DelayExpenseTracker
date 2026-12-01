/**
 * ExpenseTracker API — Cloudflare Worker + D1
 *
 * Routes (all require header  Authorization: Bearer <PIN>):
 *   GET    /api/transactions        -> list, newest first
 *   POST   /api/transactions        -> create  { id?, timestamp, type, category, amount, note }
 *   DELETE /api/transactions/:id    -> delete one
 *
 * Every response is JSON in the same shape the old Apps Script returned:
 *   { status: 'success', data?: ... }  |  { status: 'error', message: '...' }
 */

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

      if (!(await isAuthorized(request, env))) {
        return json({ status: 'error', message: 'Unauthorized' }, 401, cors);
      }

      if (path === '/api/transactions') {
        if (request.method === 'GET') return json(await listTransactions(env), 200, cors);
        if (request.method === 'POST') return json(await createTransaction(request, env, ctx), 201, cors);
      }

      const m = path.match(/^\/api\/transactions\/([^/]+)$/);
      if (m && request.method === 'DELETE') {
        return json(await deleteTransaction(decodeURIComponent(m[1]), env), 200, cors);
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
    .prepare('SELECT id, timestamp, type, category, amount, note FROM transactions ORDER BY timestamp DESC')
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

  await env.DB
    .prepare('INSERT INTO transactions (id, timestamp, type, category, amount, note) VALUES (?1, ?2, ?3, ?4, ?5, ?6)')
    .bind(tx.id, tx.timestamp, tx.type, tx.category, tx.amount, tx.note)
    .run();

  // Fire-and-forget: the user gets "saved" immediately, LINE push happens in the background.
  if (env.LINE_CHANNEL_ACCESS_TOKEN && env.LINE_USER_ID) {
    ctx.waitUntil(notifyLine(env, tx).catch(err => console.error('LINE push failed', err)));
  }

  return { status: 'success', data: tx };
}

async function deleteTransaction(id, env) {
  if (!UUID_RE.test(id)) throw new HttpError(400, 'Invalid id');
  const res = await env.DB.prepare('DELETE FROM transactions WHERE id = ?1').bind(id).run();
  if (!res.meta || res.meta.changes === 0) throw new HttpError(404, 'Transaction not found');
  return { status: 'success' };
}

// ---------------------------------------------------------------- LINE

const DAILY_LIMIT = 1000; // บาท — warn when today's expenses reach this

// Same behaviour as the old Apps Script sendLineMessage():
// only EXPENSE, shows today's total (Bangkok day) and warns at 1,000 บาท.
async function notifyLine(env, tx) {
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
    if (dailyTotal >= DAILY_LIMIT) {
      text += `\n🚨 เตือนสติ: วันนี้คุณใช้เงินเกิน ${DAILY_LIMIT.toLocaleString('th-TH')} บาทแล้วนะ! พักก่อนไหม 😅`;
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
    'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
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
