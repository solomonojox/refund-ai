'use client';
import { useState } from 'react';
import { ApiError } from '@/lib/api';
import { money } from '@/lib/format';

interface Props {
  suggestedAmount: number;
  onResolve: (body: { decision: 'approved' | 'denied'; note: string; refundAmount?: number }) => Promise<void>;
}

const NOTE_MAX = 500;

export default function ReviewForm({ suggestedAmount, onResolve }: Props) {
  const [choice, setChoice] = useState<'approved' | 'denied'>('approved');
  const [amount, setAmount] = useState(suggestedAmount > 0 ? String(suggestedAmount) : '');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const amountNum = Number(amount);
  const amountOk = choice === 'denied' || (amount.trim() !== '' && Number.isFinite(amountNum) && amountNum > 0 && Math.round(amountNum * 100) / 100 === amountNum);
  const noteOk = note.trim().length >= 3 && note.trim().length <= NOTE_MAX;
  const valid = amountOk && noteOk;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onResolve({ decision: choice, note: note.trim(), ...(choice === 'approved' ? { refundAmount: amountNum } : {}) });
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save your decision. Try again.');
      setBusy(false);
    }
  }

  return (
    <form className="review" onSubmit={submit}>
      <h3 className="review__title">Review this request</h3>
      <p className="review__lead">
        {suggestedAmount > 0 ? `If you approve, the suggested refund is ${money(suggestedAmount)}.` : 'The system has no suggested amount for this request, so enter one if you approve it.'}
      </p>

      <fieldset className="review__choice">
        <legend className="sr-only">Your decision</legend>
        <label className={`choice${choice === 'approved' ? ' is-on' : ''}`}>
          <input type="radio" name="resolution" checked={choice === 'approved'} onChange={() => setChoice('approved')} /> Approve refund
        </label>
        <label className={`choice${choice === 'denied' ? ' is-on' : ''}`}>
          <input type="radio" name="resolution" checked={choice === 'denied'} onChange={() => setChoice('denied')} /> Deny request
        </label>
      </fieldset>

      {choice === 'approved' && (
        <div className="field">
          <label className="field__label" htmlFor="amount">Refund amount (USD)</label>
          <input id="amount" className="input input--short" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} aria-invalid={!amountOk} />
          {!amountOk && <p className="field__help field__help--error">Enter an amount above zero with at most two decimals.</p>}
        </div>
      )}

      <div className="field">
        <label className="field__label" htmlFor="note">Note for the audit log</label>
        <textarea id="note" className="textarea" rows={3} maxLength={NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
        <p className="field__help">
          {choice === 'denied' ? 'The customer will see this note in their follow-up message. ' : ''}
          {note.trim().length < 3 ? 'Required, at least 3 characters.' : `${note.length}/${NOTE_MAX}`}
        </p>
      </div>

      {error && <p className="notice notice--error" role="alert">{error}</p>}
      <button type="submit" className="send" disabled={!valid || busy}>
        {busy ? 'Saving' : choice === 'approved' ? 'Approve refund' : 'Deny request'}
      </button>
    </form>
  );
}
