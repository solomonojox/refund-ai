'use client';
import { useCallback, useEffect, useState } from 'react';
import { api } from '@/lib/api';
import type { Health } from '@/lib/types';

type View = { state: 'ai' | 'rules' | 'paused' | 'down' | 'checking'; label: string; detail?: string; title: string };

export function describeHealth(health: Health | null, failed: boolean): View {
  if (failed) return { state: 'down', label: 'Backend unreachable', title: 'The API did not respond. Start the backend and reload.' };
  if (!health) return { state: 'checking', label: 'Checking status', title: 'Contacting the backend' };
  if (health.llm.mode === 'rules-only') {
    return { state: 'rules', label: 'Rules-only mode', title: 'No LLM API key is configured. Claims are read with a keyword classifier and replies use fixed templates.' };
  }
  if (health.llm.circuitOpen) {
    return { state: 'paused', label: 'AI paused, using rules', title: 'The AI provider failed repeatedly, so requests use the keyword classifier for a short while.' };
  }
  return { state: 'ai', label: 'AI-assisted', detail: health.llm.model, title: `Claims are read by ${health.llm.provider ?? 'an LLM'}. Decisions are always made by the policy engine.` };
}

export default function AiStatus() {
  const [health, setHealth] = useState<Health | null>(null);
  const [failed, setFailed] = useState(false);

  const refresh = useCallback(async () => {
    try {
      setHealth(await api.health());
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, 20_000);
    const onSent = () => void refresh(); // pick up circuit-breaker changes right after a request
    window.addEventListener('refund-sent', onSent);
    return () => {
      clearInterval(timer);
      window.removeEventListener('refund-sent', onSent);
    };
  }, [refresh]);

  const v = describeHealth(health, failed);
  return (
    <div className="status" data-state={v.state} role="status" title={v.title}>
      <span className="status__dot" aria-hidden="true" />
      <span className="status__label">{v.label}</span>
      {v.detail && <span className="status__detail">{v.detail}</span>}
    </div>
  );
}
