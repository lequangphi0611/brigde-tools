import { IssueSearchBox } from "../../shared/IssueSearchBox.tsx";
import { Button } from "../../../../shared/ui/Button.tsx";
import type { ReactNode } from "react";
import type { BacklogState } from "./api.ts";
import { STATE_OPTIONS } from "./backlog-labels.ts";
import { LABEL_ALL_HINT, toggleName, type BacklogFilter } from "./backlog-filter-logic.ts";
import styles from "./BacklogFilters.module.css";

interface BacklogFiltersProps {
  readonly filter: BacklogFilter;
  readonly counts: { readonly open: number; readonly closed: number };
  /** 134: chip Status (tên + số); rỗng → không có nhóm Status. */
  readonly statusOptions: ReadonlyArray<{ readonly name: string; readonly count: number }>;
  /** 135: chip label (tên + số); rỗng → không có nhóm Label. */
  readonly labelOptions: ReadonlyArray<{ readonly name: string; readonly count: number }>;
  readonly onChange: (next: BacklogFilter) => void;
  readonly onQChange: (q: string) => void;
  /** 134: mở hộp "Status có thể nhận". */
  readonly onEditClaimable: () => void;
  /** 135: cụm "Lưu bộ lọc", cùng hàng với hai công tắc lọc (191 A4). */
  readonly saved: ReactNode;
}

/**
 * Thanh lọc (023, 010, 134, 135): ô Tìm issue + nhóm Mở / Đóng / Tất cả (`aria-pressed`); hàng thứ hai: chip Status (nhiều), (135) chip
 * label (nhiều = có đủ), "Chưa assign ai", "Việc có thể nhận" + "Chọn Status". "Việc có thể nhận" bật thì nhóm trạng thái, chip Status,
 * chip label, "Chưa assign ai" bị tắt. Project đang xem nằm ở sidebar (048).
 */
export function BacklogFilters({ filter, counts, statusOptions, labelOptions, onChange, onQChange, onEditClaimable, saved }: BacklogFiltersProps) {
  const countOf = (s: BacklogState): number | null => (s === "open" ? counts.open : s === "closed" ? counts.closed : null);
  const locked = filter.claimable;
  return (
    <div className={styles.wrap}>
      <div className={`${styles.bar} ${styles.searchBar}`}>
        <IssueSearchBox testIdPrefix="backlog" value={filter.q} onCommit={onQChange} />
        <div className={styles.group}>
          <span className="t-label" id="backlog-state-label">Trạng thái</span>
          <div className={styles.seg} role="group" aria-labelledby="backlog-state-label" data-testid="backlog-state">
            {STATE_OPTIONS.map((o) => {
              const n = countOf(o.state);
              return (
                <button
                  key={o.state}
                  type="button"
                  className={styles.segBtn}
                  aria-pressed={filter.state === o.state}
                  data-testid={o.testId}
                  disabled={locked}
                  onClick={() => onChange({ ...filter, state: o.state })}
                >
                  {o.label}
                  {n !== null ? <span className={styles.count} data-testid={`backlog-count-${o.state}`}>{n}</span> : null}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className={styles.bar} data-testid="backlog-filters-extra">
        {statusOptions.length > 0 ? (
          <div className={`${styles.group} ${styles.chipGroup}`}>
            <span className="t-label" id="backlog-status-label">Status</span>
            <div className={styles.chips} role="group" aria-labelledby="backlog-status-label">
              {statusOptions.map((o) => {
                const on = filter.statuses.includes(o.name);
                return (
                  <button
                    key={o.name}
                    type="button"
                    className={styles.chip}
                    aria-pressed={on}
                    data-testid="backlog-status-option"
                    data-status={o.name}
                    disabled={locked}
                    onClick={() => onChange({ ...filter, statuses: toggleName(filter.statuses, o.name, !on) })}
                  >
                    <span>{o.name}</span>
                    <span className={styles.count} data-testid="backlog-status-count">{o.count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : null}
        {labelOptions.length > 0 ? (
          <div className={`${styles.group} ${styles.chipGroup}`}>
            <span className="t-label" id="backlog-label-label">Label</span>
            <div className={styles.chips} role="group" aria-labelledby="backlog-label-label">
              {labelOptions.map((o) => {
                const on = filter.labels.includes(o.name);
                return (
                  <button
                    key={o.name}
                    type="button"
                    className={styles.chip}
                    aria-pressed={on}
                    data-testid="backlog-label-option"
                    data-label={o.name}
                    disabled={locked}
                    onClick={() => onChange({ ...filter, labels: toggleName(filter.labels, o.name, !on) })}
                  >
                    <span>{o.name}</span>
                    <span className={styles.count} data-testid="backlog-label-count">{o.count}</span>
                  </button>
                );
              })}
            </div>
            {filter.labels.length >= 2 && !locked ? (
              <span className="t-meta" data-testid="backlog-label-hint">{LABEL_ALL_HINT}</span>
            ) : null}
          </div>
        ) : null}
        <button
          type="button"
          className={styles.chip}
          aria-pressed={filter.unassigned}
          data-testid="backlog-unassigned"
          disabled={locked}
          onClick={() => onChange({ ...filter, unassigned: !filter.unassigned })}
        >
          Chưa assign ai
        </button>
        <div className={styles.group}>
          <button type="button" className={styles.chip} aria-pressed={filter.claimable} data-testid="backlog-claimable" onClick={() => onChange({ ...filter, claimable: !filter.claimable })}>
            Việc có thể nhận
          </button>
          <Button variant="ghost" data-testid="backlog-claimable-edit" onClick={onEditClaimable}>
            Chọn Status
          </Button>
        </div>
        {saved}
      </div>
    </div>
  );
}
