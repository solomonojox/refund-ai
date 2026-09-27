'use client';
import { useRef } from 'react';

export const MAX_LENGTH = 1000;
const QUICK = ['It arrived damaged', 'It stopped working', 'I received the wrong item', 'I changed my mind'];

interface Props {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  ready: boolean; // customer + order chosen
  sending: boolean;
}

export default function Composer({ value, onChange, onSend, ready, sending }: Props) {
  const ref = useRef<HTMLTextAreaElement>(null);
  const canSend = ready && !sending && value.trim().length > 0;

  return (
    <div className="composer">
      <div className="quick" aria-label="Quick replies">
        {QUICK.map((q) => (
          <button key={q} type="button" className="chip" disabled={!ready || sending} onClick={() => { onChange(q); ref.current?.focus(); }}>
            {q}
          </button>
        ))}
      </div>
      <div className="composer__row">
        <label htmlFor="message" className="sr-only">Describe the problem with your order</label>
        <textarea
          id="message"
          ref={ref}
          className="textarea"
          rows={2}
          maxLength={MAX_LENGTH}
          value={value}
          disabled={!ready}
          placeholder={ready ? 'Describe what went wrong with your order' : 'Choose a customer and an order first'}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              if (canSend) onSend();
            }
          }}
        />
        <button type="button" className="send" disabled={!canSend} onClick={onSend}>
          {sending ? 'Sending' : 'Send request'}
        </button>
      </div>
      <p className="composer__foot">
        <span>Enter sends, Shift+Enter adds a new line.</span>
        {value.length > MAX_LENGTH * 0.8 && <span className="count">{value.length}/{MAX_LENGTH}</span>}
      </p>
    </div>
  );
}
