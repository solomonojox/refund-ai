'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api, ApiError } from '@/lib/api';
import type { ChatMessage, CustomerSummary, Order } from '@/lib/types';
import Composer from './Composer';
import Conversation from './Conversation';
import CustomerDesk from './CustomerDesk';

let seq = 0;
const nextId = () => `m${++seq}`;
const messageOf = (e: unknown) => (e instanceof ApiError ? e.message : 'Something unexpected went wrong. Try again.');

export default function ChatApp() {
  const [customers, setCustomers] = useState<CustomerSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [customerId, setCustomerId] = useState('');
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [orderId, setOrderId] = useState('');
  const [skus, setSkus] = useState<string[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);

  const activeCustomer = useRef('');
  const ordersRequest = useRef(0);

  useEffect(() => {
    api.customers().then(setCustomers).catch((e) => setLoadError(messageOf(e)));
  }, []);

  const loadOrders = useCallback(async (cid: string, keepSelection: boolean) => {
    const ticket = ++ordersRequest.current;
    try {
      const list = await api.orders(cid);
      if (ticket !== ordersRequest.current) return; // a newer request superseded this one
      setOrders(list);
      setOrdersError(null);
      if (!keepSelection && list.length === 1) {
        setOrderId(list[0].orderId);
        setMessages((m) => [...m, { id: nextId(), role: 'context', text: `Order ${list[0].orderId}` }]);
      }
    } catch (e) {
      if (ticket === ordersRequest.current) setOrdersError(messageOf(e));
    }
  }, []);

  function selectCustomer(id: string) {
    activeCustomer.current = id;
    setCustomerId(id);
    setOrderId('');
    setSkus([]);
    setOrders(null);
    setOrdersError(null);
    setDraft('');
    setSending(false);
    const c = customers?.find((x) => x.customerId === id);
    setMessages(
      c ? [{ id: nextId(), role: 'assistant', text: `Hi ${c.name.split(' ')[0]}. Choose an order, then tell me what went wrong.` }] : [],
    );
    if (id) void loadOrders(id, false);
    else ordersRequest.current++; // discard any in-flight order request
  }

  function selectOrder(id: string) {
    if (id === orderId) return;
    setOrderId(id);
    setSkus([]);
    setMessages((m) => [...m, { id: nextId(), role: 'context', text: `Order ${id}` }]);
  }

  const toggleSku = (sku: string) => setSkus((s) => (s.includes(sku) ? s.filter((x) => x !== sku) : [...s, sku]));

  async function send() {
    const text = draft.trim();
    if (!text || !customerId || !orderId || sending) return;
    const cid = customerId;
    const order = orders?.find((o) => o.orderId === orderId);
    const itemNames = order?.items.filter((i) => skus.includes(i.sku)).map((i) => i.name) ?? [];

    setMessages((m) => [...m, { id: nextId(), role: 'user', text, orderId, itemNames }]);
    setDraft('');
    setSending(true);
    try {
      const result = await api.submitRefund({ customerId: cid, orderId, message: text, itemSkus: skus.length ? skus : undefined });
      if (activeCustomer.current !== cid) return; // the customer changed while we waited
      setMessages((m) => [...m, { id: nextId(), role: 'assistant', text: result.reply, result, orderId }]);
      setSkus([]);
      void loadOrders(cid, true); // approved refunds change the order status
    } catch (e) {
      if (activeCustomer.current !== cid) return;
      setMessages((m) => [...m, { id: nextId(), role: 'error', text: messageOf(e) }]);
      setDraft(text); // keep what they typed so nothing is lost
    } finally {
      if (activeCustomer.current === cid) setSending(false);
      window.dispatchEvent(new Event('refund-sent'));
    }
  }

  return (
    <div className="workspace">
      <CustomerDesk
        customers={customers}
        loadError={loadError}
        customerId={customerId}
        onCustomer={selectCustomer}
        orders={orders}
        ordersError={ordersError}
        orderId={orderId}
        onOrder={selectOrder}
        skus={skus}
        onToggleSku={toggleSku}
        onExample={setDraft}
      />
      <section className="chat" aria-label="Refund chat">
        <Conversation messages={messages} sending={sending} />
        <Composer value={draft} onChange={setDraft} onSend={send} ready={Boolean(customerId && orderId)} sending={sending} />
      </section>
    </div>
  );
}
