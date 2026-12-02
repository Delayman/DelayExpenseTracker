import { useState } from 'react';
import { api, auth, ApiError } from '../api';

export function Login({ onDone }: { onDone: () => void }) {
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!pin.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await api.verify(pin.trim());
      auth.setKey(pin.trim());
      onDone();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'เข้าสู่ระบบไม่สำเร็จ');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="login" onSubmit={submit}>
      <img className="logo" src="./icon.svg" alt="" />
      <div>
        <h1>ExpenseTracker</h1>
        <p className="muted" style={{ margin: '6px 0 0' }}>ใส่รหัส PIN เพื่อเข้าใช้งาน</p>
      </div>
      <label className="field">
        <span className="sr-only">รหัส PIN</span>
        <input type="password" inputMode="numeric" autoComplete="current-password" placeholder="PIN"
          value={pin} onChange={e => setPin(e.target.value)} autoFocus />
      </label>
      {error && <p className="error-text" role="alert" style={{ margin: 0 }}>{error}</p>}
      <button type="submit" className="primary" disabled={busy || !pin.trim()}>{busy ? 'กำลังตรวจสอบ…' : 'เข้าสู่ระบบ'}</button>
    </form>
  );
}
