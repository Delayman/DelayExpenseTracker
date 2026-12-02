import type { Tx } from './types';

const TZ = 'Asia/Bangkok';
export const THAI_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
export const THAI_MONTHS_SHORT = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
const THAI_DAYS = ['อาทิตย์', 'จันทร์', 'อังคาร', 'พุธ', 'พฤหัสบดี', 'ศุกร์', 'เสาร์'];

/** 1,234.5 → "1,234.50" (decimals: 'auto' shows .xx only when needed) */
export function money(n: number, decimals: number | 'auto' = 'auto'): string {
  const d = decimals === 'auto' ? (Math.round(n * 100) % 100 === 0 ? 0 : 2) : decimals;
  return Math.abs(n).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

export function signed(tx: Pick<Tx, 'type' | 'amount'>, decimals: number | 'auto' = 2): string {
  return (tx.type === 'INCOME' ? '+' : '−') + money(tx.amount, decimals);
}

/** Parts of a date in Bangkok time. */
export function bkk(iso: string | Date) {
  const d = typeof iso === 'string' ? new Date(iso) : iso;
  const p = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', weekday: 'short', hourCycle: 'h23' })
      .formatToParts(d).map(x => [x.type, x.value])
  );
  const wd = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(p.weekday);
  return { y: +p.year, m: +p.month, d: +p.day, hh: p.hour, mm: p.minute, wd };
}

export const monthKey = (iso: string | Date) => { const b = bkk(iso); return `${b.y}-${String(b.m).padStart(2, '0')}`; };
export const dayKey = (iso: string | Date) => { const b = bkk(iso); return `${b.y}-${String(b.m).padStart(2, '0')}-${String(b.d).padStart(2, '0')}`; };

export function monthLabel(key: string, short = false): string {
  const [y, m] = key.split('-').map(Number);
  return `${(short ? THAI_MONTHS_SHORT : THAI_MONTHS)[m - 1]} ${y}`;
}

export function shiftMonth(key: string, delta: number): string {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

export function daysInMonth(key: string): number {
  const [y, m] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** "1 ธ.ค. 15:58" */
export function shortDateTime(iso: string): string {
  const b = bkk(iso);
  return `${b.d} ${THAI_MONTHS_SHORT[b.m - 1]} ${b.hh}:${b.mm}`;
}

/** "จันทร์ 30 พ.ย. 2026 · 12:18" */
export function longDateTime(iso: string): string {
  const b = bkk(iso);
  return `${THAI_DAYS[b.wd]} ${b.d} ${THAI_MONTHS_SHORT[b.m - 1]} ${b.y} · ${b.hh}:${b.mm}`;
}

/** Header for a day group: "วันนี้", "เมื่อวาน", or "จันทร์ 30 พ.ย." */
export function dayLabel(key: string): string {
  const today = dayKey(new Date());
  const yesterday = dayKey(new Date(Date.now() - 864e5));
  if (key === today) return 'วันนี้';
  if (key === yesterday) return 'เมื่อวาน';
  const [y, m, d] = key.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${THAI_DAYS[wd]} ${d} ${THAI_MONTHS_SHORT[m - 1]}`;
}

/** ISO → value for <input type="datetime-local"> in Bangkok time. */
export function toLocalInput(iso: string): string {
  const b = bkk(iso);
  return `${b.y}-${String(b.m).padStart(2, '0')}-${String(b.d).padStart(2, '0')}T${b.hh}:${b.mm}`;
}

/** <input type="datetime-local"> value (Bangkok) → ISO */
export function fromLocalInput(v: string): string {
  return new Date(`${v}:00+07:00`).toISOString();
}

export function greeting(): string {
  const h = +bkk(new Date()).hh;
  return h < 12 ? 'อรุณสวัสดิ์' : h < 17 ? 'สวัสดีตอนบ่าย' : 'สวัสดีตอนเย็น';
}
