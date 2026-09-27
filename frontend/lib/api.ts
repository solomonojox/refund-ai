import type { AdminStats, CustomerSummary, Decision, Health, Order, RefundDetail, RefundList, RefundResult } from './types';

// Inlined at build time (see NEXT_PUBLIC_API_URL in docker-compose.yml / .env).
export const API_BASE = (process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000/api').replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(readonly status: number, message: string) {
    super(message);
    this.name = 'ApiError';
  }
}

function explain(status: number, serverMessage: string): string {
  if (status === 429) return 'Too many requests in a short time. Wait a minute, then try again.';
  if (status === 401) return 'Your session has expired. Sign in again.';
  if (status === 409) return serverMessage || 'This request was already handled. Refresh to see the latest state.';
  if (status === 404) return serverMessage || 'We could not find that customer or order. Reload the page and try again.';
  if (status === 400) return `The request was rejected${serverMessage ? `: ${serverMessage}` : ''}. Check your message and try again.`;
  if (status >= 500) return 'The server hit a problem. Try again in a moment.';
  return serverMessage || `Unexpected response (${status}).`;
}

async function request<T>(path: string, init?: RequestInit, token?: string): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      cache: 'no-store',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}), ...(init?.headers ?? {}) },
    });
  } catch {
    throw new ApiError(0, `Cannot reach the server at ${API_BASE}. Check that the backend is running, then try again.`);
  }
  if (!res.ok) {
    let serverMessage = '';
    try {
      const body = await res.json();
      serverMessage = Array.isArray(body?.message) ? body.message.join(', ') : String(body?.message ?? '');
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(res.status, explain(res.status, serverMessage));
  }
  return (await res.json()) as T;
}

export const api = {
  health: () => request<Health>('/health'),
  customers: () => request<CustomerSummary[]>('/customers'),
  orders: (customerId: string) => request<Order[]>(`/customers/${encodeURIComponent(customerId)}/orders`),
  submitRefund: (body: { customerId: string; orderId: string; message: string; itemSkus?: string[] }) =>
    request<RefundResult>('/refunds', { method: 'POST', body: JSON.stringify(body) }),
};

export const adminApi = {
  login: async (email: string, password: string) => {
    try {
      return await request<{ accessToken: string; email: string; expiresIn: string }>('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) throw new ApiError(401, 'Email or password is incorrect.');
      throw e;
    }
  },
  stats: (token: string) => request<AdminStats>('/admin/stats', undefined, token),
  list: (token: string, q: { decision?: Decision; status?: string; page?: number; limit?: number }) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(q)) if (v !== undefined && v !== '') params.set(k, String(v));
    return request<RefundList>(`/admin/refunds?${params}`, undefined, token);
  },
  detail: (token: string, id: string) => request<RefundDetail>(`/admin/refunds/${encodeURIComponent(id)}`, undefined, token),
  resolve: (token: string, id: string, body: { decision: 'approved' | 'denied'; note: string; refundAmount?: number }) =>
    request<RefundDetail>(`/admin/refunds/${encodeURIComponent(id)}/resolve`, { method: 'POST', body: JSON.stringify(body) }, token),
  reset: (token: string) => request<{ customers: number; orders: number }>('/admin/reset', { method: 'POST' }, token),
};
