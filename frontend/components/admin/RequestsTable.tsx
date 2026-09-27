import { money, timeAgo } from '@/lib/format';
import type { RefundList, RefundRow } from '@/lib/types';
import { DecisionBadge } from '../Badges';

interface Props {
  list: RefundList | null;
  selectedId: string | null;
  onSelect: (id: string) => void;
  onPage: (page: number) => void;
  filtered: boolean;
  now?: number;
}

function reviewCell(r: RefundRow) {
  if (r.status === 'pending_review') return <span className="pill pill--warn">Needs review</span>;
  if (r.resolution) return <span className="muted" title="Resolved by a person">Resolved</span>;
  return <span className="muted">Automatic</span>;
}

export default function RequestsTable({ list, selectedId, onSelect, onPage, filtered, now }: Props) {
  if (!list) return <p className="muted table-empty">Loading requests</p>;
  if (list.items.length === 0) {
    return (
      <div className="table-empty">
        <p className="table-empty__title">{filtered ? 'No requests match these filters' : 'No requests yet'}</p>
        <p className="muted">{filtered ? 'Choose "All requests" above to see everything.' : 'Submit one from the Refund help page and it will show up here within seconds.'}</p>
      </div>
    );
  }
  const pages = Math.max(1, Math.ceil(list.total / list.limit));

  return (
    <>
      <div className="table-wrap">
        <table className="table">
          <thead>
            <tr>
              <th scope="col">Request</th>
              <th scope="col">Customer</th>
              <th scope="col">Decision</th>
              <th scope="col" className="num">Amount</th>
              <th scope="col">Review</th>
            </tr>
          </thead>
          <tbody>
            {list.items.map((r) => (
              <tr key={r.requestId} className={r.requestId === selectedId ? 'is-selected' : undefined} onClick={() => onSelect(r.requestId)}>
                <td>
                  <button type="button" className="rowlink" aria-current={r.requestId === selectedId ? 'true' : undefined} onClick={(e) => { e.stopPropagation(); onSelect(r.requestId); }}>{r.requestId}</button>
                  <span className="cell-sub" title={new Date(r.createdAt).toLocaleString()}>{timeAgo(r.createdAt, now)}</span>
                </td>
                <td>
                  <span>{r.customerName}</span>
                  <span className="cell-sub">{r.orderId}</span>
                </td>
                <td>
                  <DecisionBadge decision={r.decision} />
                  <span className="cell-tags">
                    <span className="tag">{r.analysis.source === 'llm' ? 'AI read' : 'Rules read'}</span>
                    {r.analysis.suspicious && <span className="tag tag--final">Flagged</span>}
                    {r.initialDecision !== r.decision && <span className="tag">Was {r.initialDecision}</span>}
                  </span>
                </td>
                <td className="num">
                  {r.decision === 'approved' ? money(r.refundAmount) : r.decision === 'escalated' && r.refundAmount > 0 ? <span className="muted">{money(r.refundAmount)} suggested</span> : <span className="muted">None</span>}
                </td>
                <td>{reviewCell(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <nav className="pager" aria-label="Pages">
        <button type="button" className="btn" disabled={list.page <= 1} onClick={() => onPage(list.page - 1)}>Previous</button>
        <span className="muted">Page {list.page} of {pages}, {list.total} request{list.total === 1 ? '' : 's'}</span>
        <button type="button" className="btn" disabled={list.page >= pages} onClick={() => onPage(list.page + 1)}>Next</button>
      </nav>
    </>
  );
}
