// User settings, stored as rows in bot_state with key 'setting:<name>'.
export const DEFAULT_SETTINGS = {
  dailyLimit: 1000,   // บาท — LINE warns when today's expenses reach this
  lineNotify: true,   // push LINE messages for new transactions / imports
};

const VALIDATORS = {
  dailyLimit: v => Number.isFinite(Number(v)) && Number(v) >= 0 && Number(v) <= 1e7 ? Math.round(Number(v)) : undefined,
  lineNotify: v => typeof v === 'boolean' ? v : undefined,
};

export async function getSettings(env) {
  const { results } = await env.DB
    .prepare(`SELECT key, value FROM bot_state WHERE key LIKE 'setting:%'`).all();
  const out = { ...DEFAULT_SETTINGS };
  for (const r of results) {
    const name = r.key.slice('setting:'.length);
    if (name in DEFAULT_SETTINGS) {
      try { out[name] = JSON.parse(r.value); } catch { /* keep default */ }
    }
  }
  return out;
}

/** Saves the known, valid keys in `patch`; returns the full settings after the change. */
export async function saveSettings(env, patch) {
  const now = new Date().toISOString();
  for (const [name, raw] of Object.entries(patch || {})) {
    if (!(name in VALIDATORS)) continue;
    const value = VALIDATORS[name](raw);
    if (value === undefined) throw Object.assign(new Error(`Invalid value for ${name}`), { status: 400 });
    await env.DB
      .prepare(`INSERT INTO bot_state (key, value, updated_at) VALUES (?1, ?2, ?3)
                ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`)
      .bind(`setting:${name}`, JSON.stringify(value), now).run();
  }
  return getSettings(env);
}
