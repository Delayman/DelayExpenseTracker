import { useEffect, useMemo, useRef, useState } from 'react';
import { auth, DEFAULT_API_URL } from '../api';
import { shortDateTime } from '../format';
import { Icon } from '../icons';
import { toCsv } from '../stats';
import type { Store } from '../store';

export function Settings({ store, onLogout, notify }: { store: Store; onLogout: () => void; notify: (m: string, err?: boolean) => void }) {
  const scb = useMemo(() => store.txs.filter(t => t.source === 'scb'), [store.txs]);
  const firstScb = scb.length ? scb[scb.length - 1].timestamp : null;
  const s = store.settings;

  // Daily limit: change locally right away, save after the user stops tapping.
  const [limit, setLimit] = useState<number | null>(null);
  const shownLimit = limit ?? s?.dailyLimit ?? 1000;
  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);
  function stepLimit(delta: number) {
    const next = Math.max(0, shownLimit + delta);
    setLimit(next);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => { store.saveSettings({ dailyLimit: next }).then(() => setLimit(null)); }, 700);
  }

  const [url, setUrl] = useState(auth.getUrl());
  const [showAdvanced, setShowAdvanced] = useState(false);

  function exportCsv() {
    const blob = new Blob([toCsv(store.txs)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `expense-tracker-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    notify(`ส่งออก ${store.txs.length} รายการแล้ว`);
  }

  function saveUrl() {
    auth.setUrl(url.trim());
    notify('บันทึกที่อยู่เซิร์ฟเวอร์แล้ว');
    store.refresh();
  }

  return (
    <main className="screen">
      <div className="screen-head"><h1>ตั้งค่า</h1></div>

      <span className="section-label">การนำเข้าอัตโนมัติ</span>
      <div className="group">
        <div className="group-row">
          <span className="badge" style={{ fontSize: 11 }}>SCB</span>
          <span className="v" style={{ fontSize: 14 }}>
            {firstScb ? <><span className="num">{scb.length}</span> รายการ · <span style={{ whiteSpace: 'nowrap' }}>ตั้งแต่ {shortDateTime(firstScb).split(' ').slice(0, 2).join(' ')}</span></> : 'ยังไม่มีรายการจาก SCB'}
          </span>
          <span className="side" style={{ color: firstScb ? 'var(--in)' : 'var(--muted)' }}>{firstScb ? 'เชื่อมแล้ว' : '—'}</span>
        </div>
        <div className="group-row">
          <span className="v" style={{ fontSize: 14 }}>แจ้งเตือนผ่าน LINE</span>
          <button type="button" role="switch" className="switch" aria-label="แจ้งเตือนผ่าน LINE"
            aria-checked={s ? s.lineNotify : true} disabled={!s}
            onClick={() => s && store.saveSettings({ lineNotify: !s.lineNotify })} />
        </div>
      </div>

      <span className="section-label">งบประมาณ</span>
      <div className="group">
        <div className="group-row">
          <span className="v" style={{ fontSize: 14 }}>เพดานรายจ่ายต่อวัน<br /><span className="sub" style={{ fontSize: 12 }}>LINE เตือนเมื่อถึง · 0 = ปิด</span></span>
          <span className="stepper">
            <button type="button" aria-label="ลด 100 บาท" onClick={() => stepLimit(-100)} disabled={!s || shownLimit <= 0}>−</button>
            <span className="val num">{shownLimit.toLocaleString('en-US')}</span>
            <button type="button" aria-label="เพิ่ม 100 บาท" onClick={() => stepLimit(100)} disabled={!s}>+</button>
          </span>
        </div>
        <div className="group-row">
          <span className="v" style={{ fontSize: 14 }}>งบรายเดือนต่อหมวด</span>
          <span className="soon">เร็วๆ นี้</span>
        </div>
      </div>

      <span className="section-label">หมวดหมู่และรายการประจำ</span>
      <div className="group">
        <div className="group-row"><span className="v" style={{ fontSize: 14 }}>จัดการหมวดหมู่</span><span className="soon">เร็วๆ นี้</span></div>
        <div className="group-row"><span className="v" style={{ fontSize: 14 }}>รายการประจำ (เงินเดือน, ค่าสมาชิก)</span><span className="soon">เร็วๆ นี้</span></div>
      </div>

      <span className="section-label">ข้อมูลและความปลอดภัย</span>
      <div className="group">
        <button type="button" className="group-row" onClick={exportCsv} disabled={!store.txs.length}>
          <span className="v" style={{ fontSize: 14 }}>ส่งออกเป็น CSV</span>
          <Icon name="download" size={16} stroke={2} style={{ color: 'var(--faint)' }} />
        </button>
        <button type="button" className="group-row" onClick={() => setShowAdvanced(v => !v)} aria-expanded={showAdvanced}>
          <span className="v" style={{ fontSize: 14 }}>เซิร์ฟเวอร์ (ขั้นสูง)</span>
          <Icon name={showAdvanced ? 'down' : 'next'} size={16} stroke={2} style={{ color: 'var(--faint)' }} />
        </button>
        {showAdvanced && (
          <div className="group-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
            <label className="field inset">
              <span className="sr-only">ที่อยู่ API</span>
              <input type="url" value={url} onChange={e => setUrl(e.target.value)} placeholder={DEFAULT_API_URL} />
            </label>
            <button type="button" className="chip on" style={{ alignSelf: 'flex-end' }} onClick={saveUrl}>บันทึก</button>
          </div>
        )}
        <button type="button" className="group-row" onClick={onLogout}>
          <span className="v" style={{ fontSize: 14, color: '#FF9B7D' }}>ออกจากระบบในเครื่องนี้</span>
          <Icon name="logout" size={16} stroke={2} style={{ color: '#FF9B7D' }} />
        </button>
      </div>

      <p className="sub" style={{ textAlign: 'center', margin: '8px 0 0' }}>
        ExpenseTracker {__APP_VERSION__}
        {store.syncedAt && <> · ซิงค์ {shortDateTime(store.syncedAt.toISOString()).split(' ').pop()}</>}
        <br /><a href="../" style={{ color: 'var(--muted)' }}>เปิดเวอร์ชันเก่า (1.0)</a>
      </p>
    </main>
  );
}
