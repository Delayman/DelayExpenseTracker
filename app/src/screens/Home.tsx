import { useMemo } from 'react';
import { MonthNav, TxRow } from '../components';
import { dayLabel, greeting, money, shortDateTime } from '../format';
import { Icon } from '../icons';
import { groupByDay, inMonth, latestBalance, streakDays, totals } from '../stats';
import type { Store } from '../store';
import type { Tx } from '../types';

export function Home({ store, month, maxMonth, onMonth, inboxCount, onInbox, onOpen }: {
  store: Store; month: string; maxMonth: string; onMonth: (m: string) => void;
  inboxCount: number; onInbox: () => void; onOpen: (tx: Tx) => void;
}) {
  const monthTxs = useMemo(() => inMonth(store.txs, month), [store.txs, month]);
  const t = useMemo(() => totals(monthTxs), [monthTxs]);
  const groups = useMemo(() => groupByDay(monthTxs), [monthTxs]);
  const bank = useMemo(() => latestBalance(store.txs), [store.txs]);
  const streak = useMemo(() => streakDays(store.txs), [store.txs]);
  const gapCount = store.gaps?.length ?? 0;

  return (
    <main className="screen">
      <div className="screen-head" style={{ alignItems: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span className="sub">{greeting()}</span>
          <MonthNav month={month} onChange={onMonth} max={maxMonth} />
        </div>
        {streak > 0
          ? <span className="streak"><Icon name="flame" size={15} stroke={2} />Streak {streak} วัน</span>
          : <span className="streak cold"><Icon name="ice" size={14} stroke={2} />Rip Streak</span>}
      </div>

      {bank ? (
        <section className="wallet" aria-label="ยอดเงินในบัญชี SCB">
          <div className="top">
            <span className="bank"><span className="logo">SCB</span>บัญชีหลัก</span>
            <button type="button" className="link-btn" style={{ color: 'var(--card-muted)' }} onClick={store.refresh} aria-label="ซิงค์ข้อมูล">
              <Icon name="refresh" size={16} className={store.loading ? 'spin' : undefined} />
            </button>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span className="label">ยอดเงินที่ใช้ได้</span>
            <span className="balance num">฿{money(bank.balance, 2)}</span>
          </div>
          <div className="foot">
            <span>อัปเดตจาก SCB · {shortDateTime(bank.at)}</span>
            {store.gaps && (gapCount === 0
              ? <span className="ok"><Icon name="check" size={14} stroke={2.4} />ยอดตรง</span>
              : <span className="bad"><Icon name="warn" size={14} stroke={2.2} />ไม่ตรง {gapCount}</span>)}
          </div>
        </section>
      ) : (
        <section className="wallet empty" aria-label="ยอดเงินในบัญชี SCB">
          <span className="bank"><span className="logo">SCB</span>ยังไม่มีข้อมูลจากธนาคาร</span>
          <span className="label">ส่งภาพแจ้งเตือน SCB Connect ผ่านคำสั่งลัด “บันทึก SCB” แล้วยอดเงินจะขึ้นที่นี่</span>
        </section>
      )}

      {store.gaps?.slice(-3).map(g => {
        const target = store.txs.find(t => t.id === (g.fix ? g.fix.id : g.toId));
        return (
          <div key={g.toId + g.fromId} className="warn-banner" role="note" style={{ flexDirection: 'column', gap: 8 }}>
            <span style={{ display: 'flex', gap: 10 }}>
              <Icon name="warn" size={18} style={{ flexShrink: 0 }} />
              {g.fix
                ? <span>ยอดหลังรายการ {shortDateTime(g.fix.at)} อาจอ่านเลขผิด: อ่านได้ <b className="num">฿{money(g.fix.reported, 2)}</b> แต่ควรเป็น <b className="num">฿{money(g.fix.expected, 2)}</b></span>
                : <span>ยอดเงินไม่ต่อกันระหว่าง {shortDateTime(g.from)} – {shortDateTime(g.to)} (ต่าง <span className="num">{g.missing > 0 ? '+' : '−'}{money(g.missing, 2)}</span>) — อาจขาดรายการ หรืออ่านเลขผิด</span>}
            </span>
            <span style={{ display: 'flex', gap: 8, justifyContent: 'flex-end' }}>
              {target && <button type="button" className="chip" onClick={() => onOpen(target)}>ตรวจสอบ</button>}
              {g.fix && target && (
                <button type="button" className="chip on" onClick={() => g.fix && store.update(target.id, { balance: g.fix.expected }).catch(() => {})}>
                  แก้เป็น ฿{money(g.fix.expected, 2)}
                </button>
              )}
            </span>
          </div>
        );
      })}

      {inboxCount > 0 && (
        <button type="button" className="banner" onClick={onInbox}>
          <span className="count">{inboxCount}</span>
          <span className="text">
            <span className="title">รายการรอระบุหมวด</span>
            <span className="hint">นำเข้าจาก SCB · แตะเพื่อจัดหมวด</span>
          </span>
          <Icon name="next" size={18} style={{ color: 'var(--accent-soft)' }} />
        </button>
      )}

      <div className="tiles">
        <div className="tile"><span className="k">รายรับ</span><span className="v num in">+{money(t.income)}</span></div>
        <div className="tile"><span className="k">รายจ่าย</span><span className="v num out">−{money(t.expense)}</span></div>
        <div className="tile"><span className="k">คงเหลือ</span><span className="v num">{t.net < 0 ? '−' : ''}{money(t.net)}</span></div>
      </div>

      <section aria-label="รายการ">
        {store.error && <p className="error-text">{store.error}</p>}
        {groups.length === 0 && (
          <div className="empty">
            <Icon name="inbox" size={28} />
            ยังไม่มีรายการในเดือนนี้
          </div>
        )}
        {groups.map(g => (
          <div key={g.day}>
            <div className="day-head">
              <span>{dayLabel(g.day)}</span>
              <span className={'num ' + (g.net >= 0 ? 'in' : '')}>{g.net >= 0 ? '+' : '−'}{money(g.net)}</span>
            </div>
            {g.items.map(tx => <TxRow key={tx.id} tx={tx} onOpen={onOpen} />)}
          </div>
        ))}
      </section>
    </main>
  );
}
