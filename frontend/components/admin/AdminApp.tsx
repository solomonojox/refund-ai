'use client';
import { useCallback, useEffect, useState } from 'react';
import type { Session } from '@/lib/types';
import Dashboard from './Dashboard';
import LoginForm from './LoginForm';
import Loading from '../Loading';

const KEY = 'wn_admin_session';

/**
 * The token lives in sessionStorage: it disappears when the tab closes. (A production build would
 * use an httpOnly cookie so scripts can never read it; noted as a trade-off in the README.)
 */
export default function AdminApp() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  console.log(session)

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(KEY);
      if (raw) setSession(JSON.parse(raw) as Session);
    } catch {
      /* storage unavailable or corrupt: show the sign-in form */
    }
    setReady(true);
  }, []);

  const login = useCallback((s: Session) => {
    try {
      sessionStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      /* the session still works until reload */
    }
    setNotice(null);
    setSession(s);
  }, []);

  const logout = useCallback((message?: string) => {
    try {
      sessionStorage.removeItem(KEY);
    } catch {
      /* ignore */
    }
    setSession(null);
    setNotice(message ?? null);
  }, []);

  if (!ready) return <Loading/>;
  if (!session) return <LoginForm notice={notice} onLogin={login} />;
  return <Dashboard session={session} onLogout={logout} />;
}
