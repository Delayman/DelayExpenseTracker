import type { BalanceGap, Settings, Tx } from './types';

// The Worker's URL isn't secret (the PIN protects the data). Can be overridden in Settings.
export const DEFAULT_API_URL = 'https://expense-tracker-api.itzdelay-dev.workers.dev';

const LS = {
  key: 'api_key',
  legacyKey: 'gas_key',
  url: 'api_url_v2',
};

function storage(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

export const auth = {
  getKey(): string | null {
    const s = storage();
    return s?.getItem(LS.key) || s?.getItem(LS.legacyKey) || null;
  },
  setKey(key: string) {
    const s = storage();
    s?.setItem(LS.key, key);
    s?.removeItem(LS.legacyKey);
  },
  clear() {
    storage()?.removeItem(LS.key);
  },
  getUrl(): string {
    return (storage()?.getItem(LS.url) || DEFAULT_API_URL).replace(/\/+$/, '');
  },
  setUrl(url: string) {
    const s = storage();
    if (!url || url.replace(/\/+$/, '') === DEFAULT_API_URL) s?.removeItem(LS.url);
    else s?.setItem(LS.url, url.replace(/\/+$/, ''));
  },
};

export class ApiError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function request<T>(path: string, init: RequestInit = {}, key = auth.getKey()): Promise<T> {
  let res: Response;
  try {
    res = await fetch(auth.getUrl() + path, {
      ...init,
      headers: {
        Authorization: `Bearer ${key ?? ''}`,
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
        ...(init.headers || {}),
      },
    });
  } catch {
    throw new ApiError(0, 'เชื่อมต่อไม่ได้ — เช็คอินเทอร์เน็ต');
  }
  let body: { status?: string; data?: T; message?: string } = {};
  try { body = await res.json(); } catch { /* non-JSON */ }
  if (res.status === 401) throw new ApiError(401, 'รหัส PIN ไม่ถูกต้อง');
  if (!res.ok || body.status !== 'success') throw new ApiError(res.status, body.message || `HTTP ${res.status}`);
  return body.data as T;
}

export const api = {
  /** Checks a PIN without saving it. */
  verify: (key: string) => request<Tx[]>('/api/transactions', {}, key),
  list: () => request<Tx[]>('/api/transactions'),
  create: (tx: Omit<Tx, 'source' | 'status' | 'balance' | 'bank_time'>) =>
    request<Tx>('/api/transactions', { method: 'POST', body: JSON.stringify(tx) }),
  update: (id: string, changes: Partial<Pick<Tx, 'type' | 'category' | 'amount' | 'note' | 'timestamp' | 'balance'>>) =>
    request<Tx>(`/api/transactions/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(changes) }),
  remove: (id: string) => request<void>(`/api/transactions/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  balanceCheck: () => request<BalanceGap[]>('/api/balance-check'),
  getSettings: () => request<Settings>('/api/settings'),
  saveSettings: (patch: Partial<Settings>) =>
    request<Settings>('/api/settings', { method: 'PUT', body: JSON.stringify(patch) }),
};
