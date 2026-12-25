import { IssueSearchBox } from "../../shared/IssueSearchBox.tsx";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconChevron, IconSliders, IconX } from "../../../../shared/ui/Icons.tsx";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { BacklogState } from "./api.ts";
import { STATE_OPTIONS } from "./backlog-labels.ts";
import { LABEL_ALL_HINT, toggleName, type BacklogFilter } from "./backlog-filter-logic.ts";
import { readFiltersOpen, saveFiltersOpen } from "./filters-open.ts";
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
  /** Đã chọn Status có thể nhận; chưa thì bấm "Việc có thể nhận" mở thẳng hộp chọn (192). */
  readonly claimableReady: boolean;
  /** 135: cụm "Lưu bộ lọc", cùng hàng với hai công tắc lọc (191 A4). */
  readonly saved: ReactNode;
}

/**
 * Thanh lọc (023, 010, 134, 135, gọn lại ở 192): một hàng gồm ô tìm, Mở / Đóng / Tất cả (`aria-pressed`), "Chưa ai nhận", "Việc có thể nhận",
 * "Bộ lọc", "Lưu bộ lọc". Chip Status (nhiều) và label (nhiều = có đủ) nằm sau "Bộ lọc"; lựa chọn mở, gập được nhớ; đang gập mà có lọc thì
 * mỗi điều kiện là một thẻ bỏ được bằng một lần bấm. "Việc có thể nhận" bật thì trạng thái, Status, label, "Chưa ai nhận" bị tắt.
 * Project đang xem nằm ở sidebar (048).
 */
export function BacklogFilters({ filter, counts, statusOptions, labelOptions, onChange, onQChange, onEditClaimable, claimableReady, saved }: BacklogFiltersProps) {
  const countOf = (s: BacklogState): number | null => (s === "open" ? counts.open : s === "closed" ? counts.closed : null);
  const locked = filter.claimable;
  const [open, setOpen] = useState(() => readFiltersOpen());
  const toggleOpen = (): void => {
    setOpen(!open);
    saveFiltersOpen(!open);
  };
  const active = [...filter.statuses.map((name) => ({ kind: "status" as const, name })), ...filter.labels.map((name) => ({ kind: "label" as const, name }))];
  const toggle = (kind: "status" | "label", name: string, on: boolean): void =>
    onChange(kind === "status" ? { ...filter, statuses: toggleName(filter.statuses, name, on) } : { ...filter, labels: toggleName(filter.labels, name, on) });
  // Bỏ một thẻ thì nút đang focus biến mất: chuyển sang thẻ đứng vào chỗ đó, hết thì sang "Bộ lọc".
  const cardsRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef<HTMLButtonElement>(null);
  const refocus = useRef<number | null>(null);
  useEffect(() => {
    const at = refocus.current;
    if (at === null) return;
    const target = cardsRef.current?.querySelectorAll("button")[at] ?? moreRef.current;
    if (target === null || target === undefined) return;
    refocus.current = null;
    target.focus();
  });
  const chip = (kind: "status" | "label", option: { readonly name: string; readonly count: number }) => {
    const on = (kind === "status" ? filter.statuses : filter.labels).includes(option.name);
    return (
      <button
        key={option.name}
        type="button"
        className={styles.chip}
        aria-pressed={on}
        data-testid={`backlog-${kind}-option`}
        {...{ [`data-${kind}`]: option.name }}
        onClick={() => toggle(kind, option.name, !on)}
      >
        <span>{option.name}</span>
        <span className={styles.count} data-testid={`backlog-${kind}-count`}>{option.count}</span>
      </button>
    );
  };
  const hasOptions = statusOptions.length + labelOptions.length > 0;
  return (
    <div className={styles.wrap}>
      <div className={styles.bar} data-testid="backlog-filters-extra">
        <div className={styles.search}>
          <IssueSearchBox testIdPrefix="backlog" value={filter.q} onCommit={onQChange} />
        </div>
        <span className="sr-only" id="backlog-state-label">Trạng thái</span>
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
        <button
          type="button"
          className={styles.chip}
          aria-pressed={filter.unassigned}
          data-testid="backlog-unassigned"
          disabled={locked}
          onClick={() => onChange({ ...filter, unassigned: !filter.unassigned })}
        >
          Chưa ai nhận
        </button>
        <button
          type="button"
          className={styles.chip}
          aria-pressed={filter.claimable}
          data-testid="backlog-claimable"
          {...(claimableReady || filter.claimable ? {} : { "aria-haspopup": "dialog" as const })}
          onClick={() => (claimableReady || filter.claimable ? onChange({ ...filter, claimable: !filter.claimable }) : onEditClaimable())}
        >
          Việc có thể nhận
        </button>
        {filter.claimable ? (
          <Button variant="ghost" data-testid="backlog-claimable-edit" onClick={onEditClaimable}>
            Chọn Status
          </Button>
        ) : null}
        {hasOptions ? (
          <button
            ref={moreRef}
            type="button"
            className={`${styles.chip} ${styles.more}`}
            aria-expanded={open && !locked}
            aria-controls="backlog-more-filters"
            data-testid="backlog-more"
            disabled={locked}
            onClick={toggleOpen}
          >
            <IconSliders size={14} />
            Bộ lọc
            {active.length > 0 ? <span className={styles.badge}>{active.length}</span> : null}
            <span className={styles.chevron}><IconChevron /></span>
          </button>
        ) : null}
        {saved}
      </div>
      {!open && !locked && active.length > 0 ? (
        <div ref={cardsRef} className={styles.chips} role="group" aria-label="Đang lọc theo" data-testid="backlog-active-filters">
          {active.map(({ kind, name }, at) => (
            <button
              key={`${kind}-${name}`}
              type="button"
              className={styles.active}
              aria-label={`Bỏ lọc ${name}`}
              onClick={() => {
                refocus.current = at;
                toggle(kind, name, false);
              }}
            >
              {name}
              <IconX size={12} />
            </button>
          ))}
        </div>
      ) : null}
      {open && !locked && hasOptions ? (
        <div id="backlog-more-filters" className={styles.panel}>
          {statusOptions.length > 0 ? (
            <div className={styles.group}>
              <span className="t-label" id="backlog-status-label">Status trên board</span>
              <div className={styles.chips} role="group" aria-labelledby="backlog-status-label">{statusOptions.map((o) => chip("status", o))}</div>
            </div>
          ) : null}
          {labelOptions.length > 0 ? (
            <div className={styles.group}>
              <span className="t-label" id="backlog-label-label">Label</span>
              <div className={styles.chips} role="group" aria-labelledby="backlog-label-label">{labelOptions.map((o) => chip("label", o))}</div>
              {filter.labels.length >= 2 ? <span className="t-meta" data-testid="backlog-label-hint">{LABEL_ALL_HINT}</span> : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
