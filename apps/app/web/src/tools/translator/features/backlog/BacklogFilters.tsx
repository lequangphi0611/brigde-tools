import { IssueSearchBox } from "../../shared/IssueSearchBox.tsx";
import type { ViewingProjectSelection } from "../../shared/use-select-viewing-project.ts";
import { ViewingProjectSelect } from "../../shared/ViewingProjectSelect.tsx";
import type { BacklogProjectDto, BacklogState } from "./api.ts";
import { STATE_OPTIONS } from "./backlog-labels.ts";
import styles from "./BacklogFilters.module.css";

interface BacklogFiltersProps {
  readonly projects: readonly BacklogProjectDto[];
  readonly selectedSeq: number;
  readonly selection: ViewingProjectSelection;
  readonly state: BacklogState;
  readonly q: string;
  readonly counts: { readonly open: number; readonly closed: number };
  readonly onStateChange: (state: BacklogState) => void;
  readonly onQChange: (q: string) => void;
  /** false: chỉ bộ chọn board (board chưa quét thì chưa có gì để lọc Mở/Đóng). */
  readonly showState?: boolean;
}

/** Thanh lọc (023, 010): ô Tìm issue + bộ chọn board (chỉ khi ≥ 2 project) + nhóm Mở / Đóng / Tất cả (`aria-pressed`). */
export function BacklogFilters({ projects, selectedSeq, selection, state, q, counts, onStateChange, onQChange, showState = true }: BacklogFiltersProps) {
  const countOf = (s: BacklogState): number | null => (s === "open" ? counts.open : s === "closed" ? counts.closed : null);
  return (
    <div className={styles.bar}>
      {showState ? <IssueSearchBox testIdPrefix="backlog" value={q} onCommit={onQChange} /> : null}
      <ViewingProjectSelect testId="backlog-project-select" label="Board" projects={projects} selectedSeq={selectedSeq} selection={selection} />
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
