import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from './api';
import type { BalanceGap, Settings, Tx } from './types';

const CACHE = 'tx_cache_v2';

function readCache(): Tx[] {
  try { return JSON.parse(localStorage.getItem(CACHE) || '[]'); } catch { return []; }
}
function writeCache(txs: Tx[]) {
  try { localStorage.setItem(CACHE, JSON.stringify(txs)); } catch { /* storage full or blocked */ }
}
const sortDesc = (txs: Tx[]) => [...txs].sort((a, b) => b.timestamp.localeCompare(a.timestamp));

export interface Store {
  txs: Tx[];
  loading: boolean;
  syncedAt: Date | null;
  error: string | null;
  settings: Settings | null;
  gaps: BalanceGap[] | null;
  refresh(): Promise<void>;
  add(tx: Omit<Tx, 'id' | 'source' | 'status' | 'balance' | 'bank_time'>): Promise<void>;
  update(id: string, changes: Partial<Pick<Tx, 'type' | 'category' | 'amount' | 'note' | 'timestamp' | 'balance'>>): Promise<void>;
  remove(id: string): Promise<void>;
  saveSettings(patch: Partial<Settings>): Promise<void>;
}

/** All app data plus optimistic actions. `onAuthError` fires when the PIN stops working. */
export function useStore(onAuthError: () => void, notify: (msg: string, isError?: boolean) => void): Store {
  const [txs, setTxs] = useState<Tx[]>(readCache);
  const [loading, setLoading] = useState(false);
  const [syncedAt, setSyncedAt] = useState<Date | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [gaps, setGaps] = useState<BalanceGap[] | null>(null);
  const txsRef = useRef(txs);
  txsRef.current = txs;

  const commit = useCallback((next: Tx[]) => {
    const sorted = sortDesc(next);
    txsRef.current = sorted;
    setTxs(sorted);
    writeCache(sorted);
  }, []);

  const fail = useCallback((e: unknown, fallback: string) => {
    if (e instanceof ApiError && e.status === 401) { onAuthError(); return; }
    notify(e instanceof Error ? e.message : fallback, true);
  }, [onAuthError, notify]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [list, s, g] = await Promise.all([
        api.list(),
        api.getSettings().catch(() => null),
        api.balanceCheck().catch(() => null),
      ]);
      commit(list);
      if (s) setSettings(s);
      setGaps(g);
      setSyncedAt(new Date());
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) onAuthError();
      else setError(e instanceof Error ? e.message : 'ซิงค์ไม่สำเร็จ');
    } finally {
      setLoading(false);
    }
  }, [commit, onAuthError]);

  useEffect(() => {
    refresh();
    const onVisible = () => { if (document.visibilityState === 'visible') refresh(); };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [refresh]);

  const add: Store['add'] = useCallback(async (input) => {
    const tx: Tx = { ...input, id: crypto.randomUUID(), source: 'manual', status: 'confirmed' };
    const before = txsRef.current;
    commit([tx, ...before]);
    try {
      await api.create(tx);
      notify('บันทึกแล้ว');
    } catch (e) {
      commit(before);
      fail(e, 'บันทึกไม่สำเร็จ');
      throw e;
    }
  }, [commit, fail, notify]);

  const update: Store['update'] = useCallback(async (id, changes) => {
    const before = txsRef.current;
    const optimistic = before.map(t => t.id === id
      ? { ...t, ...changes, status: changes.category ? 'confirmed' as const : t.status }
      : t);
    commit(optimistic);
    try {
      const saved = await api.update(id, changes);
      commit(txsRef.current.map(t => t.id === id ? { ...t, ...saved } : t));
      if ('balance' in changes || 'amount' in changes) {
        api.balanceCheck().then(setGaps).catch(() => {});
      }
    } catch (e) {
      commit(before);
      fail(e, 'แก้ไขไม่สำเร็จ');
      throw e;
    }
  }, [commit, fail]);

  const remove: Store['remove'] = useCallback(async (id) => {
    const before = txsRef.current;
    commit(before.filter(t => t.id !== id));
    try {
      await api.remove(id);
      notify('ลบแล้ว');
    } catch (e) {
      commit(before);
      fail(e, 'ลบไม่สำเร็จ');
      throw e;
    }
  }, [commit, fail, notify]);

  const saveSettings: Store['saveSettings'] = useCallback(async (patch) => {
    const before = settings;
    if (settings) setSettings({ ...settings, ...patch });
    try {
      setSettings(await api.saveSettings(patch));
    } catch (e) {
      setSettings(before);
      fail(e, 'บันทึกการตั้งค่าไม่สำเร็จ');
    }
  }, [settings, fail]);

  return { txs, loading, syncedAt, error, settings, gaps, refresh, add, update, remove, saveSettings };
}
