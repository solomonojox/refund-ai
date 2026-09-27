import { money } from '@/lib/format';
import type { AdminStats, Decision } from '@/lib/types';

export type Filters = { decision: '' | Decision; pendingOnly: boolean };

interface Props {
  stats: AdminStats | null;
  filters: Filters;
  onFilters: (f: Filters) => void;
}

export default function StatsBar({ stats, filters, onFilters }: Props) {
  const n = (v: number | undefined) => (stats ? String(v) : '...');
  const none = !filters.decision && !filters.pendingOnly;
  const cells: { key: string; label: string; value: string; active: boolean; tone?: string; onClick?: () => void }[] = [
    { key: 'total', label: 'All requests', value: n(stats?.total), active: none, onClick: () => onFilters({ decision: '', pendingOnly: false }) },
    { key: 'approved', label: 'Approved', value: n(stats?.approved), tone: 'approved', active: filters.decision === 'approved' && !filters.pendingOnly, onClick: () => onFilters({ decision: 'approved', pendingOnly: false }) },
    { key: 'denied', label: 'Denied', value: n(stats?.denied), tone: 'denied', active: filters.decision === 'denied' && !filters.pendingOnly, onClick: () => onFilters({ decision: 'denied', pendingOnly: false }) },
    { key: 'escalated', label: 'Escalated', value: n(stats?.escalated), tone: 'escalated', active: filters.decision === 'escalated' && !filters.pendingOnly, onClick: () => onFilters({ decision: 'escalated', pendingOnly: false }) },
    { key: 'pending', label: 'Awaiting review', value: n(stats?.pendingReview), tone: (stats?.pendingReview ?? 0) > 0 ? 'attention' : undefined, active: filters.pendingOnly, onClick: () => onFilters({ decision: '', pendingOnly: true }) },
  ];

  return (
    <div className="stats" role="group" aria-label="Request summary">
      {cells.map((c) => (
        <button key={c.key} type="button" className={`stat${c.tone ? ` stat--${c.tone}` : ''}${c.active ? ' is-active' : ''}`} aria-pressed={c.active} onClick={c.onClick}>
          <span className="stat__value">{c.value}</span>
          <span className="stat__label">{c.label}</span>
        </button>
      ))}
      <div className="stat stat--static">
        <span className="stat__value">{stats ? stats.flaggedSuspicious : '...'}</span>
        <span className="stat__label">Flagged as suspicious</span>
      </div>
      <div className="stat stat--static">
        <span className="stat__value">{stats ? money(stats.totalRefunded) : '...'}</span>
        <span className="stat__label">Total refunded</span>
      </div>
    </div>
  );
}
