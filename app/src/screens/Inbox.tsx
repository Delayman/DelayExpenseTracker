import { useState } from 'react';
import { CATEGORIES } from '../categories';
import { shortDateTime, signed } from '../format';
import { Icon } from '../icons';
import type { Store } from '../store';
import type { Tx } from '../types';

export function Inbox({ store, items, onOpen }: { store: Store; items: Tx[]; onOpen: (tx: Tx) => void }) {
  return (
    <main className="screen">
      <div className="screen-head">
        <div>
          <h1>Inbox</h1>
          <span className="sub">{items.length ? `รอระบุหมวด ${items.length} รายการ` : 'จัดหมวดครบแล้ว'}</span>
        </div>
        <button type="button" className="pill-btn" onClick={store.refresh} disabled={store.loading}>
          <Icon name="refresh" size={16} stroke={2} className={store.loading ? 'spin' : undefined} />ซิงค์
        </button>
      </div>

      {items.length === 0 && (
        <div className="empty">
          <Icon name="check" size={32} stroke={2} style={{ color: 'var(--in)' }} />
          <span>ไม่มีรายการค้าง</span>
          <span style={{ fontSize: 13 }}>แคปแจ้งเตือน SCB Connect แล้วรันคำสั่งลัด “บันทึก SCB” — รายการที่เดาหมวดไม่ได้จะมารออยู่ที่นี่</span>
        </div>
      )}

      {items.map(tx => <InboxCard key={tx.id} tx={tx} store={store} onOpen={onOpen} />)}
    </main>
  );
}

function InboxCard({ tx, store, onOpen }: { tx: Tx; store: Store; onOpen: (tx: Tx) => void }) {
  const [category, setCategory] = useState<string | null>(null);
  const [note, setNote] = useState(tx.note || '');
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!category) return;
    setSaving(true);
    try {
      await store.update(tx.id, { category, note: note.trim() });
    } catch {
      setSaving(false);
    }
  }

  return (
    <article className="card">
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 8 }}>
        <button type="button" className="link-btn" style={{ color: 'inherit', display: 'flex', flexDirection: 'column', gap: 2 }} onClick={() => onOpen(tx)}>
          <span className={'num ' + (tx.type === 'INCOME' ? 'in' : 'out')} style={{ fontSize: 24, fontWeight: 700 }}>{signed(tx)}</span>
          <span className="sub">{tx.type === 'INCOME' ? 'เงินเข้า' : 'เงินออก'} · {shortDateTime(tx.timestamp)}</span>
        </button>
        {tx.source === 'scb' && <span className="badge" style={{ fontSize: 11, padding: '4px 8px', borderRadius: 6 }}>SCB</span>}
      </div>

      <div className="chips" role="radiogroup" aria-label="หมวดหมู่">
        {CATEGORIES[tx.type].map(c => (
          <button key={c.value} type="button" role="radio" aria-checked={category === c.value}
            className={'chip' + (category === c.value ? ' on' : '')}
            onClick={() => setCategory(category === c.value ? null : c.value)}>
            {c.label}
          </button>
        ))}
      </div>

      <div style={{ display: 'flex', gap: 8 }}>
        <label className="field inset" style={{ flex: 1 }}>
          <Icon name="pencil" size={16} stroke={2} />
          <span className="sr-only">โน้ต</span>
          <input type="text" placeholder="เพิ่มโน้ต เช่น Shopee หูฟัง" value={note} maxLength={500}
            onChange={e => setNote(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save(); }} />
        </label>
        <button type="button" className="chip on" style={{ height: 42, padding: '0 16px', borderRadius: 12 }}
          disabled={!category || saving} onClick={save}>
          {saving ? '…' : 'บันทึก'}
        </button>
      </div>
    </article>
  );
}
