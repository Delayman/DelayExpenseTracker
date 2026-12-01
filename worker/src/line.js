import { CATEGORIES } from './categories.js';

const API = 'https://api.line.me/v2/bot/message';

export function lineEnabled(env) {
  return Boolean(env.LINE_CHANNEL_ACCESS_TOKEN && env.LINE_USER_ID);
}

export async function pushMessages(env, messages) {
  return call(env, 'push', { to: env.LINE_USER_ID, messages: messages.slice(0, 5) });
}

// Replies are free (don't count toward the monthly push quota).
export async function replyMessages(env, replyToken, messages) {
  return call(env, 'reply', { replyToken, messages: messages.slice(0, 5) });
}

async function call(env, path, body) {
  const res = await fetch(`${API}/${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.LINE_CHANNEL_ACCESS_TOKEN}` },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`LINE ${path} ${res.status}: ${await res.text()}`);
}

// LINE signs every webhook body with the channel secret (HMAC-SHA256, base64).
export async function verifySignature(env, rawBody, signature) {
  if (!env.LINE_CHANNEL_SECRET || !signature) return false;
  const key = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(env.LINE_CHANNEL_SECRET),
    { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']
  );
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(rawBody));
  const expected = btoa(String.fromCharCode(...new Uint8Array(mac)));
  if (expected.length !== signature.length) return false;
  let diff = 0;
  for (let i = 0; i < expected.length; i++) diff |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return diff === 0;
}

/** Text message asking for a category, with one quick-reply button per category. */
export function categoryQuestion(tx, remaining = 0) {
  const icon = tx.type === 'INCOME' ? '💰 เงินเข้า' : '💸 จ่ายเงิน';
  const text =
    `${icon} ${fmtMoney(tx.amount)} บาท\n` +
    `🕒 ${fmtTime(tx.bank_time || tx.timestamp)}\n` +
    `🏷️ หมวดไหน?` +
    (remaining > 0 ? `\n(รอระบุอีก ${remaining} รายการ)` : '');

  const items = CATEGORIES[tx.type].map((cat, i) => ({
    type: 'action',
    action: { type: 'postback', label: cat.slice(0, 20), data: `a=cat&id=${tx.id}&c=${i}`, displayText: cat },
  }));
  items.push({
    type: 'action',
    action: { type: 'postback', label: '⏭️ ไว้ทีหลัง', data: `a=skip&id=${tx.id}`, displayText: 'ไว้ทีหลัง' },
  });
  return { type: 'text', text, quickReply: { items } };
}

export function textMessage(text) {
  return { type: 'text', text: text.slice(0, 5000) };
}

export function fmtMoney(n) {
  return Number(n).toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function fmtTime(iso) {
  return new Date(iso).toLocaleString('th-TH', {
    timeZone: 'Asia/Bangkok', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
}
