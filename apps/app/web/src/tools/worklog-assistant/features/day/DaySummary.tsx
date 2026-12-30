import { useEffect, useId, useRef, type ReactNode } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconCalendar, IconExternal, IconRetry } from "../../../../shared/ui/Icons.tsx";
import { TruncatedText } from "../../../../shared/ui/TruncatedText.tsx";
import type { MyWorklogDayDto } from "./api.ts";
import { copy } from "./day-copy.ts";
import { formatWorklogDuration } from "./day-logic.ts";
import { headerState, rowName, selectedOf, toggled } from "./selection.ts";
import styles from "./WorklogDayPage.module.css";

interface DaySummaryProps {
  readonly day: MyWorklogDayDto;
  /** `id` của h2 nhãn ngày: đặt tên bảng. */
  readonly labelId: string;
  /** Đang Làm mới: giữ tổng/bảng cũ, nút "Đang làm mới…" vô hiệu. */
  readonly refreshing: boolean;
  readonly onRefresh: () => void;
  /** Ngày trống có chỗ soạn (không phải ngày tương lai, chưa có nháp): thêm câu chỉ bước tiếp theo (190 B5). */
  readonly showEmptyHint: boolean;
  /** Id worklog đang chọn để chuyển ngày (204). */
  readonly selection: ReadonlySet<string>;
  readonly onSelection: (ids: ReadonlySet<string>) => void;
  readonly onMove: () => void;
  /** Dòng ngay dưới tổng giờ (kết quả tự log, 206). */
  readonly note?: ReactNode;
}

/**
 * Khối tổng (090 UI-1): "Tổng: …", "Cập nhật lúc HH:mm" (giờ VN do server tính), nút Làm mới, rồi bảng worklog hoặc câu ngày trống.
 * Không ngưỡng 7h, không màu đủ/thiếu (091). Link ticket mở tab mới, tên truy cập là khoá; "mở tab mới" qua `aria-describedby`.
 * Có dòng được chọn (204) thì "Cập nhật lúc / Làm mới" nhường chỗ cho số đã chọn và "Chuyển ngày…", cùng chiều cao nên bảng không nhảy.
 * Ô Ticket (113): dòng 1 link khoá + summary, dòng 2 description một dòng + tooltip (`TruncatedText`, chỉ khi có).
 */
export function DaySummary({ day, labelId, refreshing, onRefresh, showEmptyHint, selection, onSelection, onMove, note }: DaySummaryProps) {
  const totalId = useId();
  const newTabId = useId();
  const selected = selectedOf(day.worklogs, selection);
  const all = headerState(selected.length, day.worklogs.length);
  const allRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (allRef.current !== null) allRef.current.indeterminate = all.indeterminate;
  }, [all.indeterminate, all.checked]);
  return (
    <section className={styles.block} aria-labelledby={totalId} data-testid="worklog-day-summary">
      <div className={styles.totalRow}>
        <p className={styles.total} id={totalId} data-testid="worklog-day-total" data-seconds={String(day.totalSeconds)}>
          {copy.total(formatWorklogDuration(day.totalSeconds))}
        </p>
        {selected.length === 0 ? (
          <div className={styles.readAt}>
            <p className={`${styles.muted} t-meta`} data-testid="worklog-day-read-at">
              {copy.readAt(day.readTime)}
            </p>
            <Button
              variant="secondary"
              data-testid="worklog-day-refresh"
              disabled={refreshing}
              {...(refreshing ? { "aria-busy": true } : {})}
              onClick={onRefresh}
            >
              <IconRetry />
              {refreshing ? copy.refreshing : copy.refresh}
            </Button>
          </div>
        ) : (
          <div className={styles.selectionBar} data-testid="worklog-day-selection" data-count={String(selected.length)}>
            <p className="t-body" role="status">
              {copy.move.selected(selected.length, formatWorklogDuration(selected.reduce((s, w) => s + w.timeSpentSeconds, 0)))}
            </p>
            <Button variant="primary" data-testid="worklog-day-move-open" onClick={onMove}>
              <IconCalendar />
              {copy.move.open}
            </Button>
          </div>
        )}
      </div>
      {note}
      {day.worklogs.length === 0 ? (
        <>
          <p className={`${styles.muted} t-body`} data-testid="worklog-day-empty">
            {copy.empty}
          </p>
          {showEmptyHint ? (
            <p className={`${styles.hint} t-body`} data-testid="worklog-day-empty-hint">
              {copy.emptyHint}
            </p>
          ) : null}
        </>
      ) : (
        <div className={styles.tableScroll} role="region" aria-label={copy.listRegion} tabIndex={0}>
          <span id={newTabId} className="sr-only">
            {copy.newTab}
          </span>
          <table className={styles.table} aria-labelledby={labelId} data-testid="worklog-day-list">
            <colgroup>
              <col className={styles.cPick} />
              <col className={styles.cStart} />
              <col />
              <col className={styles.cDuration} />
            </colgroup>
            <thead className={styles.thead}>
              <tr>
                <th scope="col" className={styles.pickCell}>
                  <label className={styles.tick}>
                    <input
                      ref={allRef}
                      type="checkbox"
                      aria-label={copy.move.selectAll}
                      data-testid="worklog-day-select-all"
                      checked={all.checked}
                      onChange={() => onSelection(new Set(all.checked ? [] : day.worklogs.map((w) => w.id)))}
                    />
                  </label>
                </th>
                <th scope="col">{copy.columns.start}</th>
                <th scope="col">{copy.columns.ticket}</th>
                <th scope="col" className={styles.right}>
                  {copy.columns.duration}
                </th>
              </tr>
            </thead>
            <tbody>
              {day.worklogs.map((w) => (
                <tr key={w.id} className={styles.row} data-testid="worklog-day-row" data-worklog-id={w.id} data-selected={selection.has(w.id)}>
                  <td className={styles.pickCell}>
                    <label className={styles.tick}>
                      <input
                        type="checkbox"
                        aria-label={rowName(w)}
                        data-testid="worklog-day-row-select"
                        checked={selection.has(w.id)}
                        onChange={(e) => onSelection(toggled(selection, w.id, e.target.checked))}
                      />
                    </label>
                  </td>
                  <td className={`${styles.cell} ${styles.num} t-body`} data-testid="worklog-day-row-start">
                    {w.startTime}
                  </td>
                  <td className={`${styles.cell} t-body`}>
                    <div className={styles.ticketCell}>
                      <span className={styles.ticket}>
                        <a
                          className={styles.issue}
                          href={w.issueUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-describedby={newTabId}
                          data-testid="worklog-day-row-issue"
                        >
                          {w.issueKey}
                          <IconExternal />
                        </a>
                        {w.issueSummary === null ? null : (
                          <span className={styles.summary} title={w.issueSummary} data-testid="worklog-day-row-summary">
                            {w.issueSummary}
                          </span>
                        )}
                      </span>
                      {w.description === undefined ? null : <TruncatedText text={w.description} testId="worklog-day-row-description" />}
                    </div>
                  </td>
                  <td
                    className={`${styles.cell} ${styles.num} ${styles.right} t-body`}
                    data-testid="worklog-day-row-duration"
                    data-seconds={String(w.timeSpentSeconds)}
                  >
                    {formatWorklogDuration(w.timeSpentSeconds)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
