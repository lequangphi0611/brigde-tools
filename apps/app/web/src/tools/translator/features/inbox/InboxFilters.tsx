import { IssueSearchBox } from "../../shared/IssueSearchBox.tsx";
import type { InboxState } from "./api.ts";
import { STATE_OPTIONS } from "./inbox-search.ts";
import styles from "./InboxFilters.module.css";

interface InboxFiltersProps {
  readonly q: string;
  readonly state: InboxState;
  readonly counts: { readonly open: number; readonly closed: number };
  readonly onQChange: (q: string) => void;
  readonly onStateChange: (state: InboxState) => void;
}

/** Thanh lọc của Inbox (010): Tìm issue → Trạng thái (`aria-pressed`). Project đang xem nằm ở sidebar (048). */
export function InboxFilters({ q, state, counts, onQChange, onStateChange }: InboxFiltersProps) {
  const countOf = (s: InboxState): number | null => (s === "open" ? counts.open : s === "closed" ? counts.closed : null);
  return (
    <div className={styles.bar}>
      <IssueSearchBox testIdPrefix="inbox" value={q} onCommit={onQChange} />
      <div className={styles.group}>
        <span className="t-label" id="inbox-state-label">Trạng thái</span>
        <div className={styles.seg} role="group" aria-labelledby="inbox-state-label" data-testid="inbox-state">
          {STATE_OPTIONS.map((o) => {
            const n = countOf(o.state);
            return (
              <button key={o.state} type="button" className={styles.segBtn} aria-pressed={state === o.state} data-testid={o.testId} onClick={() => onStateChange(o.state)}>
                {o.label}
                {n !== null ? <span className={styles.count} data-testid={`inbox-count-${o.state}`}>{n}</span> : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
