'use client';
import { useEffect, useRef } from 'react';
import type { ChatMessage } from '@/lib/types';
import DecisionSlip from './DecisionSlip';

const REF = /(RR-[0-9A-F]{8})/;
/** Reference ids must not wrap mid-token, so wrap them in a no-break span. */
function withRefs(text: string) {
  return text.split(REF).map((part, i) => (i % 2 ? <span key={i} className="nowrap">{part}</span> : part));
}

export default function Conversation({ messages, sending }: { messages: ChatMessage[]; sending: boolean }) {
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'end' });
  }, [messages, sending]);

  return (
    <div className="log" role="log" aria-live="polite" aria-label="Conversation">
      {messages.length === 0 && (
        <div className="empty">
          <p className="empty__title">Start with a customer</p>
          <p>Pick a demo customer, choose an order, then describe what went wrong.</p>
        </div>
      )}

      {messages.map((m) => {
        if (m.role === 'context') return <p key={m.id} className="divider"><span>{m.text}</span></p>;
        if (m.role === 'error') return <p key={m.id} className="notice notice--error" role="alert">{m.text}</p>;
        if (m.role === 'user') {
          return (
            <div key={m.id} className="msg msg--user">
              <p className="bubble">{m.text}</p>
              <p className="msg__meta">Order {m.orderId}{m.itemNames.length ? `, ${m.itemNames.join(', ')}` : ''}</p>
            </div>
          );
        }
        return (
          <div key={m.id} className="msg msg--assistant">
            <p className="bubble">{withRefs(m.text)}</p>
            {m.result && <DecisionSlip result={m.result} orderId={m.orderId ?? ''} />}
          </div>
        );
      })}

      {sending && (
        <div className="msg msg--assistant" aria-label="Reviewing your request">
          <p className="bubble bubble--typing"><span className="dots" aria-hidden="true"><i /><i /><i /></span><span className="sr-only">Reviewing your request</span></p>
        </div>
      )}
      <div ref={end} />
    </div>
  );
}
