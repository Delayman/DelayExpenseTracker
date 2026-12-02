import { useEffect, useState } from 'react';
import { CATEGORIES } from '../categories';
import { fromLocalInput, toLocalInput } from '../format';
import { Icon } from '../icons';
import type { Store } from '../store';
import type { TxType } from '../types';
import { useEscape } from './useEscape';

export function AddSheet({ store, onClose }: { store: Store; onClose: () => void }) {
  const [type, setType] = useState<TxType>('EXPENSE');
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(CATEGORIES.EXPENSE[0].value);
  const [note, setNote] = useState('');
  const [when, setWhen] = useState(() => toLocalInput(new Date().toISOString()));
  const [saving, setSaving] = useState(false);
  useEscape(onClose);

  useEffect(() => { setCategory(CATEGORIES[type][0].value); }, [type]);

  const value = parseFloat(amount.replace(/,/g, ''));
  const valid = Number.isFinite(value) && value > 0;
  const isExp = type === 'EXPENSE';

  async function save() {
    if (!valid || saving) return;
    setSaving(true);
    try {
      await store.add({ type, category, amount: Math.round(value * 100) / 100, note: note.trim(), timestamp: fromLocalInput(when) });
      onClose();
    } catch {
      setSaving(false);
    }
  }

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label="เพิ่มรายการ">
      <form className="inner" onSubmit={e => { e.preventDefault(); save(); }}>
        <div className="sheet-head">
          <button type="button" className="icon-btn" aria-label="ปิด" onClick={onClose}><Icon name="close" size={18} stroke={2.2} /></button>
          <span className="t">เพิ่มรายการ</span>
          <span style={{ width: 40 }} />
        </div>

        <div className="seg" role="group" aria-label="ประเภท">
          <button type="button" className={isExp ? 'on out' : ''} aria-pressed={isExp} onClick={() => setType('EXPENSE')}>รายจ่าย</button>
          <button type="button" className={!isExp ? 'on in' : ''} aria-pressed={!isExp} onClick={() => setType('INCOME')}>รายรับ</button>
        </div>

        <label className="amount-input">
          <span className="sub">จำนวนเงิน (บาท)</span>
          <span className="row">
            <span className={'sign num ' + (isExp ? 'out' : 'in')}>{isExp ? '−' : '+'}</span>
            <input className={'num ' + (isExp ? 'out' : 'in')} type="text" inputMode="decimal" placeholder="0"
              value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d.,]/g, ''))} autoFocus
              style={{ width: `${Math.max(1, amount.length) * 0.62 + 0.2}em` }} />
          </span>
        </label>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span className="section-label">หมวดหมู่</span>
          <div className="cat-grid" role="radiogroup" aria-label="หมวดหมู่">
            {CATEGORIES[type].map(c => (
              <button key={c.value} type="button" role="radio" aria-checked={category === c.value}
                className={'cat-tile' + (category === c.value ? ' on' : '')} onClick={() => setCategory(c.value)}>
                <Icon name={c.icon} size={22} />
                {c.short}
              </button>
            ))}
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <label className="field">
            <Icon name="pencil" size={18} stroke={2} />
            <span className="sr-only">โน้ต</span>
            <input type="text" placeholder="โน้ต เช่น ข้าวมันไก่" value={note} maxLength={500} onChange={e => setNote(e.target.value)} />
          </label>
          <label className="field">
            <Icon name="calendar" size={18} stroke={2} />
            <span className="sr-only">วันและเวลา</span>
            <input type="datetime-local" value={when} onChange={e => e.target.value && setWhen(e.target.value)} />
          </label>
        </div>

        <div className="actions">
          <span className="sub" style={{ textAlign: 'center' }}>รายการจาก SCB ไม่ต้องกรอกเอง — ใช้คำสั่งลัด “บันทึก SCB”</span>
          <button type="submit" className="primary" disabled={!valid || saving}>{saving ? 'กำลังบันทึก…' : 'บันทึก'}</button>
        </div>
      </form>
    </div>
  );
}
