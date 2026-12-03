import { IssueSearchBox } from "../../shared/IssueSearchBox.tsx";
import type { InboxProjectDto, InboxState } from "./api.ts";
import { projectLabel, STATE_OPTIONS } from "./inbox-search.ts";
import styles from "./InboxFilters.module.css";

interface InboxFiltersProps {
  readonly q: string;
  readonly projects: readonly InboxProjectDto[];
  readonly selectedSeq: number | undefined;
  readonly state: InboxState;
  readonly counts: { readonly open: number; readonly closed: number };
  /** false: chỉ bộ chọn project (Inbox chưa có issue nào thì không có gì để tìm/lọc trạng thái). */
  readonly showSearchAndState: boolean;
  readonly onQChange: (q: string) => void;
  readonly onProjectChange: (seq: number | undefined) => void;
  readonly onStateChange: (state: InboxState) => void;
}

/** Thanh lọc của Inbox (010): Tìm issue → Project (≥ 2 project) → Trạng thái (`aria-pressed`). */
export function InboxFilters({ q, projects, selectedSeq, state, counts, showSearchAndState, onQChange, onProjectChange, onStateChange }: InboxFiltersProps) {
  const countOf = (s: InboxState): number | null => (s === "open" ? counts.open : s === "closed" ? counts.closed : null);
  return (
    <div className={styles.bar}>
      {showSearchAndState ? <IssueSearchBox testIdPrefix="inbox" value={q} onCommit={onQChange} /> : null}
      {projects.length >= 2 ? (
        <div className={styles.group}>
          <label htmlFor="inbox-project-select" className="t-label">Project</label>
          <select
            id="inbox-project-select"
            data-testid="inbox-project-select"
            className={styles.select}
            value={selectedSeq === undefined ? "" : String(selectedSeq)}
            onChange={(e) => onProjectChange(e.target.value === "" ? undefined : Number(e.target.value))}
          >
            <option value="">Mọi project</option>
            {projects.map((p) => (
              <option key={p.seq} value={p.seq}>{projectLabel(p)}</option>
            ))}
          </select>
        </div>
      ) : null}
      {showSearchAndState ? (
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
      ) : null}
    </div>
  );
}
