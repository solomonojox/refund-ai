import { DECISION_LABEL } from '@/lib/format';
import type { Decision } from '@/lib/types';
import { Glyph } from './DecisionSlip';

export function DecisionBadge({ decision }: { decision: Decision }) {
  return (
    <span className={`badge badge--${decision}`}>
      <Glyph decision={decision} size={14} />
      {DECISION_LABEL[decision]}
    </span>
  );
}
