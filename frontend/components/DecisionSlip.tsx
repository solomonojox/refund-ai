'use client';
import { useState } from 'react';
import { money } from '@/lib/format';
import type { Decision, RefundResult } from '@/lib/types';

const COPY: Record<Decision, { title: string; note: string }> = {
  approved: { title: 'Approved', note: 'Your refund is on its way.' },
  denied: { title: 'Denied', note: 'No refund for this request.' },
  escalated: { title: 'Escalated', note: 'A member of our team will review it.' },
};

export function Glyph({ decision, size = 22 }: { decision: Decision; size?: number }) {
  const common = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2.4, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  if (decision === 'approved') return <svg {...common}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>;
  if (decision === 'denied') return <svg {...common}><path d="M6 6l12 12M18 6L6 18" /></svg>;
  return <svg {...common}><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></svg>;
}

export default function DecisionSlip({ result, orderId }: { result: RefundResult; orderId: string }) {
  const [copied, setCopied] = useState(false);
  const c = COPY[result.decision];

  async function copy() {
    try {
      await navigator.clipboard.writeText(result.requestId);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard unavailable; the reference is still selectable text */
    }
  }

  return (
    <article className={`slip slip--${result.decision}`} aria-label={`Decision: ${c.title}`}>
      <header className="slip__head">
        <span className="slip__glyph"><Glyph decision={result.decision} /></span>
        <div>
          <h3 className="slip__title">{c.title}</h3>
          <p className="slip__note">{c.note}</p>
        </div>
      </header>
      <dl className="slip__body">
        {result.decision === 'approved' && (
          <div className="slip__row slip__row--amount">
            <dt>Refund amount</dt>
            <dd className="slip__amount">{money(result.refundAmount)}</dd>
          </div>
        )}
        <div className="slip__row">
          <dt>Order</dt>
          <dd>{orderId}</dd>
        </div>
        <div className="slip__row">
          <dt>Reference</dt>
          <dd>
            <span className="slip__ref">{result.requestId}</span>
            <button type="button" className="linkish" onClick={copy}>{copied ? 'Copied' : 'Copy'}</button>
          </dd>
        </div>
      </dl>
    </article>
  );
}
