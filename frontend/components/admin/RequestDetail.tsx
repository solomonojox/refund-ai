'use client';
import { ACTOR_LABEL, clock, dateTime, EVENT_LABEL, FLAG_TEXT, humanize, money, REASON_LABEL, REASON_TEXT, RULE_LABEL } from '@/lib/format';
import type { RefundDetail } from '@/lib/types';
import { DecisionBadge } from '../Badges';
import ReviewForm from './ReviewForm';

interface Props {
  detail: RefundDetail | null;
  loading: boolean;
  error: string | null;
  onClose: () => void;
  onResolve: (id: string, body: { decision: 'approved' | 'denied'; note: string; refundAmount?: number }) => Promise<void>;
}

const RESULT_LABEL = { pass: 'Passed', fail: 'Failed', escalate: 'Needs a person', info: 'Note' } as const;

export default function RequestDetail({ detail, loading, error, onClose, onResolve }: Props) {
  if (error) return <aside className="detail"><p className="notice notice--error" role="alert">{error}</p></aside>;
  if (!detail) {
    return (
      <aside className="detail detail--empty" aria-label="Request details">
        {loading ? <p className="muted">Loading request</p> : <><p className="empty__title">Select a request</p><p className="muted">You will see how it was read, which rules applied, and every step that was taken.</p></>}
      </aside>
    );
  }
  const a = detail.analysis;
  const m = a.meta;

  return (
    <aside className="detail" aria-label={`Request ${detail.requestId}`}>
      <header className="detail__head">
        <div>
          <h2 className="detail__title">{detail.requestId}</h2>
          <p className="muted">{dateTime(detail.createdAt)}</p>
        </div>
        <button type="button" className="btn btn--ghost detail__close" onClick={onClose}>Close</button>
      </header>

      <div className="detail__summary">
        <DecisionBadge decision={detail.decision} />
        {detail.status === 'pending_review' && <span className="pill pill--warn">Needs review</span>}
        <dl className="kv">
          <div><dt>Customer</dt><dd>{detail.customerName} ({detail.customerId})</dd></div>
          <div><dt>Order</dt><dd>{detail.orderId}</dd></div>
          {detail.itemSkus.length > 0 && <div><dt>Items claimed</dt><dd>{detail.itemSkus.join(', ')}</dd></div>}
          <div><dt>{detail.decision === 'approved' ? 'Refund amount' : detail.refundAmount > 0 ? 'Suggested amount' : 'Refund amount'}</dt><dd>{detail.refundAmount > 0 ? money(detail.refundAmount) : 'None'}</dd></div>
          <div><dt>Policy version</dt><dd>{detail.policyVersion}</dd></div>
        </dl>
      </div>

      {detail.resolution && (
        <section className="dsec dsec--resolved">
          <h3>Resolved by a person</h3>
          <p>{detail.resolution.by} {detail.resolution.decision === 'approved' ? `approved ${money(detail.resolution.refundAmount)}` : 'denied the request'} on {dateTime(detail.resolution.at)}.</p>
          <p className="muted">Note: {detail.resolution.note}</p>
        </section>
      )}

      {detail.status === 'pending_review' && (
        <ReviewForm key={detail.requestId} suggestedAmount={detail.refundAmount} onResolve={(body) => onResolve(detail.requestId, body)} />
      )}

      <section className="dsec">
        <h3>What the customer wrote</h3>
        <blockquote className="quote">{detail.message}</blockquote>
      </section>

      <section className="dsec">
        <h3>How it was read</h3>
        <dl className="kv">
          <div><dt>Read by</dt><dd>{a.source === 'llm' ? `AI model${m?.model ? ` (${m.model})` : ''}` : 'Keyword classifier'}</dd></div>
          <div><dt>Reason</dt><dd>{REASON_LABEL[a.reason] ?? humanize(a.reason)}, confidence {Math.round(a.confidence * 100)}%</dd></div>
          {a.summary && <div><dt>Summary</dt><dd>{a.summary}</dd></div>}
          {m?.latencyMs != null && <div><dt>AI call</dt><dd>{m.latencyMs} ms{m.tokens?.input != null ? `, ${m.tokens.input} tokens in, ${m.tokens.output ?? 0} out` : ''}</dd></div>}
        </dl>
        {m?.fallbackReason && <p className="notice notice--info">The AI model was unavailable, so keyword rules were used. Cause: {m.fallbackReason}</p>}
        {m?.skipped && <p className="notice notice--info">The AI model was not called: {m.skipped}.</p>}
        {a.flags.length > 0 && (
          <div className="flags" role="alert">
            <p className="flags__title">Flagged as suspicious</p>
            <ul>
              {a.flags.map((f) => (
                <li key={f}>{FLAG_TEXT[f] ?? humanize(f)} <span className="muted">({f})</span></li>
              ))}
            </ul>
            {m?.evidence && <p className="muted">Evidence: “{m.evidence}”</p>}
            {m?.contradiction && <p className="muted">Conflict: {m.contradiction}</p>}
          </div>
        )}
      </section>

      <section className="dsec">
        <h3>Why this decision</h3>
        <ul className="chips" aria-label="Decision reasons">
          {detail.reasonCodes.map((c) => <li key={c} className="chip chip--static">{REASON_TEXT[c] ?? humanize(c)}</li>)}
        </ul>
        <ol className="trace" aria-label="Rules checked, in order">
          {detail.ruleTrace.map((r, i) => (
            <li key={`${r.rule}-${i}`} className={`trace__row trace__row--${r.result}`}>
              <span className="trace__result">{RESULT_LABEL[r.result]}</span>
              <span className="trace__rule">{RULE_LABEL[r.rule] ?? humanize(r.rule)}</span>
              <span className="trace__detail">{r.detail}</span>
            </li>
          ))}
        </ol>
      </section>

      <section className="dsec">
        <h3>Reply sent to the customer</h3>
        <blockquote className="quote">{detail.customerReply}</blockquote>
        {detail.followUpReply && (<><p className="muted">Follow-up after review</p><blockquote className="quote">{detail.followUpReply}</blockquote></>)}
      </section>

      <section className="dsec">
        <h3>Audit trail</h3>
        <ol className="timeline" aria-label="Audit trail">
          {detail.audit.map((e, i) => (
            <li key={i} className={`timeline__item timeline__item--${e.actor}`}>
              <time className="timeline__time" dateTime={e.at}>{clock(e.at)}</time>
              <div>
                <p className="timeline__event"><span className="timeline__actor">{ACTOR_LABEL[e.actor] ?? e.actor}</span> {EVENT_LABEL[e.event] ?? humanize(e.event)}</p>
                {e.detail && <p className="timeline__detail">{e.detail}</p>}
              </div>
            </li>
          ))}
        </ol>
      </section>
    </aside>
  );
}
