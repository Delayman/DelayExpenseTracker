import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { auth } from './api';
import { TabBar, type Tab } from './components';
import { monthKey } from './format';
import { pending } from './stats';
import { useStore } from './store';
import type { Tx } from './types';
import { Login } from './screens/Login';
import { Home } from './screens/Home';
import { Inbox } from './screens/Inbox';
import { Insights } from './screens/Insights';
import { Settings } from './screens/Settings';
import { AddSheet } from './screens/AddSheet';
import { DetailSheet } from './screens/DetailSheet';

export function App() {
  const [hasKey, setHasKey] = useState(() => !!auth.getKey());
  if (!hasKey) return <Login onDone={() => setHasKey(true)} />;
  return <Main onLogout={() => { auth.clear(); setHasKey(false); }} />;
}

function Main({ onLogout }: { onLogout: () => void }) {
  const [tab, setTab] = useState<Tab>('home');
  const [month, setMonth] = useState(() => monthKey(new Date()));
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [toast, setToast] = useState<{ msg: string; err: boolean } | null>(null);
  const toastTimer = useRef<number>();

  const notify = useCallback((msg: string, err = false) => {
    setToast({ msg, err });
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), err ? 4000 : 2000);
  }, []);

  const onAuthError = useCallback(() => {
    notify('รหัส PIN ไม่ถูกต้อง กรุณาเข้าสู่ระบบใหม่', true);
    onLogout();
  }, [notify, onLogout]);

  const store = useStore(onAuthError, notify);
  const inbox = useMemo(() => pending(store.txs), [store.txs]);
  const openTx = openId ? store.txs.find(t => t.id === openId) || null : null;
  const thisMonth = monthKey(new Date());

  useEffect(() => { window.scrollTo(0, 0); }, [tab]);

  const open = useCallback((tx: Tx) => setOpenId(tx.id), []);

  return (
    <div className="app">
      {tab === 'home' && <Home store={store} month={month} maxMonth={thisMonth} onMonth={setMonth} inboxCount={inbox.length} onInbox={() => setTab('inbox')} onOpen={open} />}
      {tab === 'inbox' && <Inbox store={store} items={inbox} onOpen={open} />}
      {tab === 'insights' && <Insights store={store} month={month} maxMonth={thisMonth} onMonth={setMonth} />}
      {tab === 'settings' && <Settings store={store} onLogout={onLogout} notify={notify} />}

      <TabBar tab={tab} onTab={setTab} onAdd={() => setAdding(true)} inboxCount={inbox.length} />

      {adding && <AddSheet store={store} onClose={() => setAdding(false)} />}
      {openTx && <DetailSheet store={store} tx={openTx} onClose={() => setOpenId(null)} />}
      {toast && <div className={'toast' + (toast.err ? ' err' : '')} role="status">{toast.msg}</div>}
    </div>
  );
}
