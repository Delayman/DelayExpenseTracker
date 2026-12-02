import { useMemo } from 'react';
import { categoryOf } from '../categories';
import { MonthNav } from '../components';
import { money } from '../format';
import { byCategory, dailyExpense, elapsedDays, inMonth, totals } from '../stats';
import type { Store } from '../store';

const CHART_H = 120;

export function Insights({ store, month, maxMonth, onMonth }: {
  store: Store; month: string; maxMonth: string; onMonth: (m: string) => void;
}) {
  const monthTxs = useMemo(() => inMonth(store.txs, month), [store.txs, month]);
  const t = useMemo(() => totals(monthTxs), [monthTxs]);
  const cats = useMemo(() => byCategory(monthTxs, 'EXPENSE'), [monthTxs]);
  const incomeCats = useMemo(() => byCategory(monthTxs, 'INCOME'), [monthTxs]);
  const days = useMemo(() => dailyExpense(monthTxs, month), [monthTxs, month]);
  const limit = store.settings?.dailyLimit ?? 1000;
  const elapsed = elapsedDays(month);

  const past = days.slice(0, elapsed);
  const avg = elapsed ? t.expense / elapsed : 0;
  const overDays = limit > 0 ? past.filter(v => v >= limit).length : 0;
  const zeroDays = past.filter(v => v === 0).length;

  // Scale bars to the larger of 1.6× the limit or the biggest normal day; huge outliers are capped and labelled.
  const sorted = [...past].sort((a, b) => b - a);
  const scaleMax = Math.max(limit * 1.6, sorted[1] || sorted[0] || 1, 1);
  const peak = sorted[0] || 0;
  const peakDay = peak > scaleMax ? days.indexOf(peak) : -1;

  return (
    <main className="screen">
      <div className="screen-head" style={{ alignItems: 'center' }}>
        <h1>สรุปเดือน</h1>
        <MonthNav month={month} onChange={onMonth} max={maxMonth} />
      </div>

      <section className="card" style={{ border: 0 }} aria-label="รายจ่ายตามหมวด">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-end' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span className="sub">ใช้ไปทั้งหมด</span>
            <span className="num" style={{ fontSize: 28, fontWeight: 700 }}>฿{money(t.expense)}</span>
          </div>
          <div style={{ textAlign: 'right' }}>
            <span className="sub">รับเข้า</span><br />
            <span className="num in" style={{ fontWeight: 600 }}>+{money(t.income)}</span>
          </div>
        </div>
        {cats.length > 0 ? (
          <>
            <div className="stack-bar" role="img" aria-label="สัดส่วนรายจ่ายแต่ละหมวด">
              {cats.map(c => <div key={c.category} style={{ width: `${c.share * 100}%`, background: categoryOf(c.category, 'EXPENSE').fg }} />)}
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              {cats.map(c => (
                <div key={c.category} className="legend-row">
                  <span className="sw" style={{ background: categoryOf(c.category, 'EXPENSE').fg }} />
                  <span className="name">{categoryOf(c.category, 'EXPENSE').label}</span>
                  <span className="pct num">{(c.share * 100).toFixed(c.share < 0.1 ? 1 : 0)}%</span>
                  <span className="amt num">{money(c.amount)}</span>
                </div>
              ))}
            </div>
          </>
        ) : <span className="sub">ยังไม่มีรายจ่ายในเดือนนี้</span>}
      </section>

      <section className="card" style={{ border: 0 }} aria-label="รายจ่ายรายวัน">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>รายจ่ายรายวัน</span>
          {limit > 0 && <span className="sub" style={{ fontSize: 12 }}>เส้นประ = เพดาน {money(limit)} บาท</span>}
        </div>
        <div className="chart">
          {limit > 0 && limit <= scaleMax && <div className="limit" style={{ bottom: Math.round(limit / scaleMax * CHART_H) }} />}
          {days.map((v, i) => {
            const future = i >= elapsed;
            const h = future ? 8 : v === 0 ? 3 : Math.max(6, Math.round(Math.min(v, scaleMax) / scaleMax * CHART_H));
            const cls = future ? 'bar future' : v === 0 ? 'bar' : limit > 0 && v >= limit ? 'bar over' : 'bar spent';
            return <div key={i} className={cls} style={{ height: h }} title={`${i + 1}: ${money(v)} บาท`} />;
          })}
          {peakDay >= 0 && (
            <span className="num" style={{ position: 'absolute', top: -10, left: `calc(${(peakDay + 0.5) / days.length * 100}% - 24px)`, width: 48, textAlign: 'center', fontSize: 10, color: 'var(--out)' }}>
              {money(peak)}
            </span>
          )}
        </div>
        <div className="axis num">
          <span>1</span><span>8</span><span>15</span><span>22</span><span>{days.length}</span>
        </div>
      </section>

      <div className="tiles">
        <div className="tile"><span className="k">เฉลี่ย/วัน</span><span className="v num">{money(Math.round(avg))}</span></div>
        <div className="tile"><span className="k">เกินเพดาน</span><span className="v out"><span className="num">{overDays}</span> วัน</span></div>
        <div className="tile"><span className="k">ไม่ใช้เลย</span><span className="v in"><span className="num">{zeroDays}</span> วัน</span></div>
      </div>

      {incomeCats.length > 0 && (
        <section className="card" style={{ border: 0 }} aria-label="รายรับตามหมวด">
          <span style={{ fontSize: 15, fontWeight: 600 }}>รายรับ</span>
          {incomeCats.map(c => (
            <div key={c.category} className="legend-row">
              <span className="sw" style={{ background: categoryOf(c.category, 'INCOME').fg }} />
              <span className="name">{categoryOf(c.category, 'INCOME').label}</span>
              <span className="pct num">{(c.share * 100).toFixed(0)}%</span>
              <span className="amt num in">+{money(c.amount)}</span>
            </div>
          ))}
        </section>
      )}
    </main>
  );
}
