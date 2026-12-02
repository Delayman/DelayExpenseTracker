import type { IconName } from './icons';
import type { TxType } from './types';

export interface Category {
  value: string;   // what is stored in the database (emoji + Thai name, same as v1 and the LINE bot)
  label: string;   // full display name
  short: string;   // for tight places (Add grid)
  icon: IconName;
  fg: string;
  bg: string;
}

export const UNCATEGORIZED = '❓ ยังไม่ระบุ';

export const CATEGORIES: Record<TxType, Category[]> = {
  EXPENSE: [
    { value: '🍔 อาหาร/เครื่องดื่ม', label: 'อาหาร/เครื่องดื่ม', short: 'อาหาร', icon: 'food', fg: '#FF9B6B', bg: '#3A2418' },
    { value: '🚗 เดินทาง/น้ำมัน', label: 'เดินทาง/น้ำมัน', short: 'เดินทาง', icon: 'car', fg: '#6CB8FF', bg: '#13283A' },
    { value: '🛒 ของใช้ส่วนตัว', label: 'ของใช้ส่วนตัว', short: 'ของใช้', icon: 'bag', fg: '#7CC4FF', bg: '#1B2A3A' },
    { value: '🏠 ค่าบ้าน/น้ำ/ไฟ', label: 'ค่าบ้าน/น้ำ/ไฟ', short: 'ค่าบ้าน', icon: 'home', fg: '#7FD99A', bg: '#1E2E22' },
    { value: '🎮 บันเทิง/เกม', label: 'บันเทิง/เกม', short: 'บันเทิง/เกม', icon: 'game', fg: '#C4A8FF', bg: '#2A1F3A' },
    { value: '📦 อื่นๆ', label: 'อื่นๆ', short: 'อื่นๆ', icon: 'box', fg: '#AEB4BE', bg: '#262A31' },
  ],
  INCOME: [
    { value: '💼 เงินเดือน', label: 'เงินเดือน', short: 'เงินเดือน', icon: 'briefcase', fg: '#4ADE9B', bg: '#173A2A' },
    { value: '⚡ รายได้เสริม', label: 'รายได้เสริม', short: 'รายได้เสริม', icon: 'zap', fg: '#F5D24B', bg: '#33300F' },
    { value: '📈 เงินปันผล/ดอกเบี้ย', label: 'เงินปันผล/ดอกเบี้ย', short: 'ปันผล/ดอกเบี้ย', icon: 'trend', fg: '#5EE0D0', bg: '#10302F' },
    { value: '🎁 อื่นๆ', label: 'อื่นๆ', short: 'อื่นๆ', icon: 'gift', fg: '#FF9FC8', bg: '#3A1F2C' },
  ],
};

const PENDING: Category = { value: UNCATEGORIZED, label: 'ยังไม่ระบุหมวด', short: 'ยังไม่ระบุ', icon: 'question', fg: '#FFC94D', bg: '#3A2F12' };

/** Categories counted as "frivolous" for the No-Spend Streak (same as v1). */
export const FRIVOLOUS = new Set(['🎮 บันเทิง/เกม', '🛒 ของใช้ส่วนตัว', '📦 อื่นๆ']);

export function categoryOf(value: string, type: TxType): Category {
  if (value === UNCATEGORIZED) return PENDING;
  const found = CATEGORIES[type].find(c => c.value === value) || CATEGORIES.EXPENSE.concat(CATEGORIES.INCOME).find(c => c.value === value);
  if (found) return found;
  // Unknown (e.g. renamed later): strip a leading emoji for display.
  const label = value.replace(/^[^\p{L}\p{N}]+/u, '').trim() || value;
  return { value, label, short: label, icon: type === 'INCOME' ? 'gift' : 'box', fg: '#AEB4BE', bg: '#262A31' };
}
