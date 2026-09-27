'use client';
import { useState } from 'react';
import { adminApi, ApiError } from '@/lib/api';
import type { Session } from '@/lib/types';

export default function LoginForm({ notice, onLogin }: { notice: string | null; onLogin: (s: Session) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const r = await adminApi.login(email.trim(), password);
      onLogin({ token: r.accessToken, email: r.email });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Sign-in failed. Try again.');
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="login__card" onSubmit={submit}>
        <h1 className="login__title">Sign in to the support dashboard</h1>
        {notice && <p className="notice notice--info" role="status">{notice}</p>}
        <div className="field">
          <label className="field__label" htmlFor="email">Email</label>
          <input id="email" className="input" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field">
          <label className="field__label" htmlFor="password">Password</label>
          <input id="password" className="input" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </div>
        {error && <p className="notice notice--error" role="alert">{error}</p>}
        <button type="submit" className="send login__submit" disabled={busy || !email || !password}>{busy ? 'Signing in' : 'Sign in'}</button>
        <p className="field__help">Demo account: admin@worknoon.test with password Admin123!, unless you changed ADMIN_EMAIL or ADMIN_PASSWORD in .env.</p>
      </form>
    </div>
  );
}
