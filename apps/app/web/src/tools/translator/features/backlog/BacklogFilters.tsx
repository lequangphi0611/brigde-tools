import { IssueSearchBox } from "../../shared/IssueSearchBox.tsx";
import type { BacklogState } from "./api.ts";
import { STATE_OPTIONS } from "./backlog-labels.ts";
import styles from "./BacklogFilters.module.css";

interface BacklogFiltersProps {
  readonly state: BacklogState;
  readonly q: string;
  readonly counts: { readonly open: number; readonly closed: number };
  readonly onStateChange: (state: BacklogState) => void;
  readonly onQChange: (q: string) => void;
}

/** Thanh lọc (023, 010): ô Tìm issue + nhóm Mở / Đóng / Tất cả (`aria-pressed`). Project đang xem nằm ở sidebar (048). */
export function BacklogFilters({ state, q, counts, onStateChange, onQChange }: BacklogFiltersProps) {
  const countOf = (s: BacklogState): number | null => (s === "open" ? counts.open : s === "closed" ? counts.closed : null);
  return (
    <div className={styles.bar}>
      <IssueSearchBox testIdPrefix="backlog" value={q} onCommit={onQChange} />
      <div className={styles.group}>
        <span className="t-label" id="backlog-state-label">Trạng thái</span>
        <div className={styles.seg} role="group" aria-labelledby="backlog-state-label" data-testid="backlog-state">
          {STATE_OPTIONS.map((o) => {
            const n = countOf(o.state);
            return (
              <button key={o.state} type="button" className={styles.segBtn} aria-pressed={state === o.state} data-testid={o.testId} onClick={() => onStateChange(o.state)}>
                {o.label}
                {n !== null ? <span className={styles.count} data-testid={`backlog-count-${o.state}`}>{n}</span> : null}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
