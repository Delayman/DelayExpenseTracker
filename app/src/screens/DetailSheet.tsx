import { useEffect, useState } from 'react';
import { CATEGORIES, UNCATEGORIZED, categoryOf } from '../categories';
import { CatIcon } from '../components';
import { fromLocalInput, longDateTime, money, signed, toLocalInput } from '../format';
import { Icon } from '../icons';
import type { Store } from '../store';
import type { Tx } from '../types';
import { useEscape } from './useEscape';

export function DetailSheet({ store, tx, onClose }: { store: Store; tx: Tx; onClose: () => void }) {
  const fromBank = tx.source === 'scb' || !!tx.bank_time;
  const [category, setCategory] = useState(tx.category);
  const [note, setNote] = useState(tx.note || '');
  const [amount, setAmount] = useState(String(tx.amount));
  const [when, setWhen] = useState(toLocalInput(tx.timestamp));
  const [balance, setBalance] = useState(tx.balance == null ? '' : tx.balance.toFixed(2));
  const [armed, setArmed] = useState(false);
  const [saving, setSaving] = useState(false);
  useEscape(onClose);

  useEffect(() => {
    if (!armed) return;
    const t = window.setTimeout(() => setArmed(false), 3000);
    return () => window.clearTimeout(t);
  }, [armed]);

  const value = parseFloat(amount.replace(/,/g, ''));
  const validAmount = Number.isFinite(value) && value >= 0;
  const balValue = parseFloat(balance.replace(/,/g, ''));
  const validBalance = balance.trim() === '' || Number.isFinite(balValue);

  async function save() {
    if (!validAmount || !validBalance || saving) return;
    const changes: Parameters<Store['update']>[1] = {};
    if (category !== tx.category && category !== UNCATEGORIZED) changes.category = category;
    if (note.trim() !== (tx.note || '')) changes.note = note.trim();
    if (!fromBank && Math.round(value * 100) / 100 !== tx.amount) changes.amount = Math.round(value * 100) / 100;
    if (!fromBank && when !== toLocalInput(tx.timestamp)) changes.timestamp = fromLocalInput(when);
    if (fromBank) {
      const nextBal = balance.trim() === '' ? null : Math.round(balValue * 100) / 100;
      if (nextBal !== (tx.balance ?? null)) changes.balance = nextBal;
    }
    if (Object.keys(changes).length === 0) return onClose();
    setSaving(true);
    try {
      await store.update(tx.id, changes);
      onClose();
    } catch {
      setSaving(false);
    }
  }

  async function remove() {
    if (!armed) return setArmed(true);
    setSaving(true);
    try {
      await store.remove(tx.id);
      onClose();
    } catch {
      setSaving(false);
      setArmed(false);
    }
  }

  const current = categoryOf(category, tx.type);

  return (
    <div className="sheet" role="dialog" aria-modal="true" aria-label="รายละเอียดรายการ">
      <div className="inner">
        <div className="sheet-head">
          <button type="button" className="icon-btn" aria-label="กลับ" onClick={onClose}><Icon name="back" size={18} stroke={2.2} /></button>
          <span className="t">รายละเอียด</span>
          <span style={{ width: 40 }} />
        </div>

        <div className="hero">
          <CatIcon value={category} type={tx.type} large />
          <span className={'big num ' + (tx.type === 'INCOME' ? 'in' : 'out')}>{signed({ type: tx.type, amount: validAmount ? value : tx.amount })}</span>
          <span className="sub">{longDateTime(tx.timestamp)}</span>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <span className="section-label">หมวดหมู่ · {current.label}</span>
          <div className="chips" role="radiogroup" aria-label="หมวดหมู่">
            {CATEGORIES[tx.type].map(c => (
              <button key={c.value} type="button" role="radio" aria-checked={category === c.value}
                className={'chip' + (category === c.value ? ' on' : '')} onClick={() => setCategory(c.value)}>
                {c.label}
              </button>
            ))}
          </div>
        </div>

        <div className="group">
          <label className="group-row">
            <span className="k">โน้ต</span>
            <span className="v"><input type="text" placeholder="เพิ่มโน้ต" value={note} maxLength={500} onChange={e => setNote(e.target.value)} /></span>
          </label>
          <label className="group-row">
            <span className="k">จำนวนเงิน</span>
            {fromBank
              ? <><span className="v num">{money(tx.amount, 2)}</span><span className="side"><Icon name="lock" size={13} stroke={2} />จากธนาคาร</span></>
              : <span className="v"><input className="num" type="text" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d.,]/g, ''))} /></span>}
          </label>
          <label className="group-row">
            <span className="k">เวลา</span>
            {fromBank
              ? <><span className="v">{longDateTime(tx.timestamp).split(' · ').pop()}</span><span className="side"><Icon name="lock" size={13} stroke={2} />จากธนาคาร</span></>
              : <span className="v"><input type="datetime-local" value={when} onChange={e => e.target.value && setWhen(e.target.value)} style={{ colorScheme: 'dark' }} /></span>}
          </label>
        </div>

        {fromBank && (
          <div className="group">
            <div className="group-row"><span className="badge" style={{ fontSize: 11 }}>SCB</span><span className="v" style={{ fontWeight: 600, fontSize: 14 }}>นำเข้าจาก SCB Connect</span></div>
            <label className="group-row">
              <span className="k">คงเหลือ</span>
              <span className="v"><input className="num" type="text" inputMode="decimal" placeholder="ไม่ทราบ" value={balance}
                onChange={e => setBalance(e.target.value.replace(/[^\d.,-]/g, ''))} style={{ textAlign: 'right' }} /></span>
              <span className="side"><Icon name="pencil" size={13} stroke={2} /></span>
            </label>
            <div className="group-row" style={{ minHeight: 0, paddingTop: 0 }}>
              <span className="sub" style={{ fontSize: 12 }}>ถ้าคำสั่งลัดอ่านตัวเลขผิด แก้ให้ตรงกับแจ้งเตือน SCB ได้ที่นี่</span>
            </div>
          </div>
        )}

        <div className="actions two">
          <button type="button" className={'danger' + (armed ? ' armed' : '')} onClick={remove} disabled={saving}>
            {armed ? 'แตะอีกครั้งเพื่อลบ' : 'ลบรายการ'}
          </button>
          <button type="button" className="primary" onClick={save} disabled={saving || !validAmount || !validBalance}>{saving ? 'กำลังบันทึก…' : 'บันทึก'}</button>
        </div>
      </div>
    </div>
  );
}
