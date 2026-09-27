'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { adminApi, ApiError } from '@/lib/api';
import { clock } from '@/lib/format';
import type { AdminStats, RefundDetail, RefundList, Session } from '@/lib/types';
import RequestDetail from './RequestDetail';
import RequestsTable from './RequestsTable';
import StatsBar, { Filters } from './StatsBar';

export const PAGE_SIZE = 12;
const POLL_MS = 10_000;
const messageOf = (e: unknown) => (e instanceof ApiError ? e.message : 'Something unexpected went wrong. Try again.');

interface Props {
  session: Session;
  onLogout: (notice?: string) => void;
}

export default function Dashboard({ session, onLogout }: Props) {
  const { token } = session;
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [list, setList] = useState<RefundList | null>(null);
  const [filters, setFilters] = useState<Filters>({ decision: '', pendingOnly: false });
  const [page, setPage] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [updatedAt, setUpdatedAt] = useState<Date | null>(null);

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<RefundDetail | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [resetMsg, setResetMsg] = useState<string | null>(null);

  const listTicket = useRef(0);
  const detailRef = useRef<HTMLDivElement>(null);

  /** A 401 anywhere means the token is gone; go back to the sign-in form. */
  const authFailed = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) {
        onLogout('Your session expired. Sign in again.');
        return true;
      }
      return false;
    },
    [onLogout],
  );

  const refresh = useCallback(async () => {
    const ticket = ++listTicket.current;
    try {
      const [s, l] = await Promise.all([
        adminApi.stats(token),
        adminApi.list(token, { decision: filters.decision || undefined, status: filters.pendingOnly ? 'pending_review' : undefined, page, limit: PAGE_SIZE }),
      ]);
      if (ticket !== listTicket.current) return; // superseded by a newer request
      setStats(s);
      setList(l);
      setError(null);
      setUpdatedAt(new Date());
    } catch (e) {
      if (authFailed(e)) return;
      if (ticket === listTicket.current) setError(messageOf(e));
    }
  }, [token, filters, page, authFailed]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // Live updates: poll while the tab is visible so new customer requests appear on their own.
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void refresh();
    }, POLL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  // Load (and keep fresh) the selected request.
  useEffect(() => {
    if (!selectedId) return;
    let cancelled = false;
    adminApi
      .detail(token, selectedId)
      .then((d) => {
        if (!cancelled) {
          setDetail(d);
          setDetailError(null);
        }
      })
      .catch((e) => {
        if (!authFailed(e) && !cancelled) setDetailError(messageOf(e));
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, token, updatedAt, authFailed]);

  function select(id: string) {
    if (id !== selectedId) {
      setDetail(null);
      setDetailError(null);
      setSelectedId(id);
    }
    // On narrow screens the panel sits below the table.
    if (typeof window !== 'undefined' && window.matchMedia?.('(max-width: 1100px)').matches) {
      setTimeout(() => detailRef.current?.scrollIntoView?.({ behavior: 'smooth', block: 'start' }), 50);
    }
  }

  function close() {
    setSelectedId(null);
    setDetail(null);
    setDetailError(null);
  }

  async function resolve(id: string, body: { decision: 'approved' | 'denied'; note: string; refundAmount?: number }) {
    try {
      const updated = await adminApi.resolve(token, id, body);
      setDetail(updated);
      await refresh();
    } catch (e) {
      if (authFailed(e)) return;
      throw e; // the form shows it next to the button
    }
  }

  async function reset() {
    if (!window.confirm('Reset all demo data? This deletes every refund request and restores the 15 demo customers and their orders.')) return;
    try {
      await adminApi.reset(token);
      close();
      setPage(1);
      setResetMsg('Demo data was reset.');
      await refresh();
    } catch (e) {
      if (!authFailed(e)) setResetMsg(messageOf(e));
    }
  }

  const changeFilters = (f: Filters) => {
    setFilters(f);
    setPage(1);
  };

  return (
    <div className="page">
      <header className="dash__head">
        <div>
          <h1 className="dash__title">Support dashboard</h1>
          <p className="muted">Every refund request, how it was decided, and the ones waiting for a person.</p>
        </div>
        <div className="dash__tools">
          <span className="muted" aria-live="polite">{updatedAt ? `Updated ${clock(updatedAt)}` : 'Loading'}</span>
          <button type="button" className="btn" onClick={() => void refresh()}>Refresh</button>
          <span className="muted">{session.email}</span>
          <button type="button" className="btn btn--ghost" onClick={() => onLogout()}>Sign out</button>
        </div>
      </header>

      {error && <p className="notice notice--error" role="alert">{error}</p>}

      <StatsBar stats={stats} filters={filters} onFilters={changeFilters} />

      <div className="dash">
        <section className="dash__list" aria-label="Refund requests">
          <RequestsTable list={list} selectedId={selectedId} onSelect={select} onPage={setPage} filtered={Boolean(filters.decision || filters.pendingOnly)} />
        </section>
        <div ref={detailRef} className="dash__detail">
          <RequestDetail detail={detail} loading={Boolean(selectedId) && !detail} error={detailError} onClose={close} onResolve={resolve} />
        </div>
      </div>

      <details className="tricky dash__tools-panel">
        <summary>Demo tools</summary>
        <p className="field__help">Clears all refund requests and restores the seeded customers and orders, so you can run the demo again from a clean state.</p>
        <button type="button" className="btn" onClick={reset}>Reset demo data</button>
        {resetMsg && <p className="field__help" role="status">{resetMsg}</p>}
      </details>
    </div>
  );
}
