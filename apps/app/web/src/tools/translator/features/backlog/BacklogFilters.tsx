import { IssueSearchBox } from "../../shared/IssueSearchBox.tsx";
import type { BacklogProjectDto, BacklogState } from "./api.ts";
import { projectName, STATE_OPTIONS } from "./backlog-labels.ts";
import styles from "./BacklogFilters.module.css";

interface BacklogFiltersProps {
  readonly projects: readonly BacklogProjectDto[];
  readonly selectedSeq: number;
  readonly state: BacklogState;
  readonly q: string;
  readonly counts: { readonly open: number; readonly closed: number };
  readonly onProjectChange: (seq: number) => void;
  readonly onStateChange: (state: BacklogState) => void;
  readonly onQChange: (q: string) => void;
  readonly onQPendingChange?: (pending: boolean) => void;
  /** false: chỉ bộ chọn board (board chưa quét thì chưa có gì để lọc Mở/Đóng). */
  readonly showState?: boolean;
}

/** Thanh lọc (023, 010): ô Tìm issue + bộ chọn board (chỉ khi ≥ 2 project) + nhóm Mở / Đóng / Tất cả (`aria-pressed`). */
export function BacklogFilters({ projects, selectedSeq, state, q, counts, onProjectChange, onStateChange, onQChange, onQPendingChange, showState = true }: BacklogFiltersProps) {
  const countOf = (s: BacklogState): number | null => (s === "open" ? counts.open : s === "closed" ? counts.closed : null);
  return (
    <div className={styles.bar}>
      {showState ? <IssueSearchBox testIdPrefix="backlog" value={q} onCommit={onQChange} {...(onQPendingChange ? { onPendingChange: onQPendingChange } : {})} /> : null}
      {projects.length >= 2 ? (
        <div className={styles.group}>
          <label htmlFor="backlog-project-select" className="t-label">Board</label>
          <select id="backlog-project-select" data-testid="backlog-project-select" className={styles.select} value={selectedSeq} onChange={(e) => onProjectChange(Number(e.target.value))}>
            {projects.map((p) => (
              <option key={p.seq} value={p.seq}>{projectName(p)}</option>
            ))}
          </select>
        </div>
      ) : null}
      {showState ? (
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
      ) : null}
    </div>
  );
}
