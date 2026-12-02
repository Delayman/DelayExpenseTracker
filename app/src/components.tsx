import { categoryOf } from './categories';
import { money, monthLabel, shiftMonth, shortDateTime, signed } from './format';
import { Icon, type IconName } from './icons';
import type { Tx } from './types';

export function CatIcon({ tx, value, type, large }: { tx?: Tx; value?: string; type?: Tx['type']; large?: boolean }) {
  const c = categoryOf(tx ? tx.category : value || '', tx ? tx.type : type || 'EXPENSE');
  return (
    <span className={'cat-icon' + (large ? ' lg' : '')} style={{ background: c.bg, color: c.fg }}>
      <Icon name={c.icon} size={large ? 28 : 20} />
    </span>
  );
}

export function TxRow({ tx, onOpen, showDate = false }: { tx: Tx; onOpen: (tx: Tx) => void; showDate?: boolean }) {
  const c = categoryOf(tx.category, tx.type);
  const title = tx.note || c.label;
  const time = shortDateTime(tx.timestamp);
  const meta = [tx.note ? c.label : null, showDate ? time : time.split(' ').pop()].filter(Boolean).join(' · ');
  return (
    <button type="button" className="tx" onClick={() => onOpen(tx)}>
      <CatIcon tx={tx} />
      <span className="main">
        <span className="title">{title}</span>
        <span className="meta">
          {tx.source === 'scb' && <><span className="badge">SCB</span>{' '}</>}
          {meta}
        </span>
      </span>
      <span className={'amt num ' + (tx.type === 'INCOME' ? 'in' : 'out')}>{signed(tx)}</span>
    </button>
  );
}

export function MonthNav({ month, onChange, max }: { month: string; onChange: (m: string) => void; max: string }) {
  return (
    <div className="month-nav" role="group" aria-label="เลือกเดือน">
      <button type="button" className="icon-btn sm" aria-label="เดือนก่อน" onClick={() => onChange(shiftMonth(month, -1))}>
        <Icon name="back" size={16} stroke={2.2} />
      </button>
      <span className="label">{monthLabel(month, true)}</span>
      <button type="button" className="icon-btn sm" aria-label="เดือนถัดไป" disabled={month >= max} onClick={() => onChange(shiftMonth(month, 1))}>
        <Icon name="next" size={16} stroke={2.2} />
      </button>
    </div>
  );
}

export type Tab = 'home' | 'inbox' | 'insights' | 'settings';

export function TabBar({ tab, onTab, onAdd, inboxCount }: { tab: Tab; onTab: (t: Tab) => void; onAdd: () => void; inboxCount: number }) {
  const item = (id: Tab, icon: IconName, label: string, badge?: number) => (
    <button type="button" className="tab" aria-current={tab === id ? 'page' : undefined} onClick={() => onTab(id)}>
      <Icon name={icon} size={22} />
      {label}
      {badge ? <span className="dot">{badge > 99 ? '99+' : badge}</span> : null}
    </button>
  );
  return (
    <nav className="tabbar" aria-label="เมนูหลัก">
      {item('home', 'home', 'หน้าหลัก')}
      {item('inbox', 'inbox', 'Inbox', inboxCount)}
      <button type="button" className="fab" aria-label="เพิ่มรายการ" onClick={onAdd}>
        <Icon name="plus" size={26} stroke={2.4} />
      </button>
      {item('insights', 'chart', 'สรุป')}
      {item('settings', 'sliders', 'ตั้งค่า')}
    </nav>
  );
}

export function Money({ value, className }: { value: number; className?: string }) {
  return <span className={'num ' + (className || '')}>{money(value)}</span>;
}
