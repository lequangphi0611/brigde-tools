import { Link } from "@tanstack/react-router";
import { useId, type ReactNode } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconRetry, IconWarn } from "../../../../shared/ui/Icons.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { formatWorklogDuration } from "../day/index.ts";
import type { DayStatus, WorklogCalendarDto } from "./api.ts";
import { copy } from "./calendar-copy.ts";
import { calendarRows, shortCountOf, type CalendarDayCell } from "./calendar-logic.ts";
import styles from "./WorklogCalendarPage.module.css";

interface CalendarSummaryProps {
  readonly calendar: WorklogCalendarDto;
  /** `id` của h2 nhãn kỳ: đặt tên bảng (và khối, khi kỳ toàn tương lai). */
  readonly labelId: string;
  /** Đang Làm mới: giữ lưới cũ, "Đang làm mới…", mọi nút Nghỉ vô hiệu. */
  readonly refreshing: boolean;
  /** Các ngày đang lưu ngày nghỉ (chỉ nút của ngày đó vô hiệu + `aria-busy`). */
  readonly saving: readonly string[];
  /** Câu lỗi lưu ngày nghỉ (khi có). */
  readonly saveError: string | null;
  readonly onRefresh: () => void;
  /** Bấm Nghỉ / Bỏ nghỉ: `dayOff` là giá trị định lưu. */
  readonly onToggle: (date: string, dayOff: boolean) => void;
}

type LabelKind = Exclude<DayStatus, "future">;

/** Nhãn trạng thái đúng dáng trong ô (dùng cả ở chú giải): Thiếu/Đủ/Nghỉ là `StatusBadge`, Hôm nay là `StatusBadge` `accent`, Cuối tuần là chữ nhạt. */
function StatusLabel({ status, children, testId }: { readonly status: LabelKind; readonly children: ReactNode; readonly testId?: string }) {
  const t = testId === undefined ? {} : { "data-testid": testId };
  if (status === "short") return <StatusBadge tone="warning" {...t}>{children}</StatusBadge>;
  if (status === "ok") return <StatusBadge tone="ok" {...t}>{children}</StatusBadge>;
  if (status === "day_off") return <StatusBadge tone="neutral" {...t}>{children}</StatusBadge>;
  if (status === "today") return <StatusBadge tone="accent" {...t}>{children}</StatusBadge>;
  return <span className={`${styles.weekendLabel} t-label`} {...t}>{children}</span>;
}

function DayCell({ cell, disabled, busy, onToggle }: { readonly cell: CalendarDayCell; readonly disabled: boolean; readonly busy: boolean; readonly onToggle: (date: string, dayOff: boolean) => void }) {
  const content = (
    <>
      <span className={styles.dayNumber}>{cell.dayNumber}</span>
      {cell.totalText === null ? null : (
        <span className={styles.dayTotal} data-testid="worklog-calendar-day-total">
          {cell.totalText}
        </span>
      )}
      {cell.statusLabel === null ? null : (
        <span className={styles.status}>
          <StatusLabel status={cell.status as LabelKind} testId="worklog-calendar-day-status">
            {cell.statusLabel}
          </StatusLabel>
        </span>
      )}
    </>
  );
  return (
    <td
      className={styles.day}
      data-testid="worklog-calendar-day"
      data-date={cell.date}
      data-status={cell.status}
      data-day-off={String(cell.dayOff)}
      {...(cell.seconds === null ? {} : { "data-seconds": String(cell.seconds) })}
    >
      {cell.link === null ? (
        <div className={styles.dayIn}>{content}</div>
      ) : (
        <Link
          to="/worklog-assistant/day"
          search={{ date: cell.link.date }}
          className={styles.dayIn}
          aria-label={cell.link.ariaLabel}
          data-testid="worklog-calendar-day-link"
        >
          {content}
        </Link>
      )}
      {cell.toggle === null ? null : (
        <div className={styles.dayAct}>
          <button
            type="button"
            className={styles.offBtn}
            data-on={String(cell.dayOff)}
            aria-label={cell.toggle.ariaLabel}
            disabled={disabled || busy}
            {...(busy ? { "aria-busy": true } : {})}
            data-testid="worklog-calendar-day-off-toggle"
            onClick={() => onToggle(cell.date, !cell.dayOff)}
          >
            {cell.toggle.text}
          </button>
        </div>
      )}
    </td>
  );
}

const LEGEND: readonly LabelKind[] = ["short", "ok", "day_off", "today", "weekend"];

/**
 * Khối lịch (091 mục UI): hàng tóm tắt (tổng, số ngày thiếu, "Cập nhật lúc", Làm mới; kỳ toàn tương lai: một câu), lỗi lưu ngày nghỉ,
 * lưới tuần × T2–CN + "Tổng tuần", chú giải. Mọi quyết định (ô, nhãn, link, nút) ở `calendarRows`.
 */
export function CalendarSummary({ calendar, labelId, refreshing, saving, saveError, onRefresh, onToggle }: CalendarSummaryProps) {
  const totalId = useId();
  const rows = calendarRows(calendar);
  const future = calendar.totalSeconds === null;
  const shortCount = shortCountOf(calendar);
  return (
    <section className={styles.block} aria-labelledby={future ? labelId : totalId} data-testid="worklog-calendar-summary">
      {future ? (
        <p className={`${styles.muted} t-body`} data-testid="worklog-calendar-future-note">
          {copy.futureNote}
        </p>
      ) : (
        <div className={styles.totalRow}>
          <p className={styles.total} id={totalId} data-testid="worklog-calendar-total" data-seconds={String(calendar.totalSeconds)}>
            {copy.total(formatWorklogDuration(calendar.totalSeconds))}
          </p>
          <StatusBadge tone={shortCount === 0 ? "ok" : "warning"} data-testid="worklog-calendar-short-count" data-count={String(shortCount)}>
            {copy.shortCount(shortCount)}
          </StatusBadge>
          <div className={styles.readAt}>
            {calendar.read === null ? null : (
              <p className={`${styles.muted} t-meta`} data-testid="worklog-calendar-read-at">
                {copy.readAt(calendar.read.readTime)}
              </p>
            )}
            <Button
              variant="secondary"
              data-testid="worklog-calendar-refresh"
              disabled={refreshing}
              {...(refreshing ? { "aria-busy": true } : {})}
              onClick={onRefresh}
            >
              <IconRetry />
              {refreshing ? copy.refreshing : copy.refresh}
            </Button>
          </div>
        </div>
      )}
      {saveError === null ? null : (
        <p className={`${styles.saveError} t-meta`} role="alert" data-testid="worklog-calendar-day-off-error">
          <IconWarn />
          <span>{saveError}</span>
        </p>
      )}
      <div className={styles.gridScroll}>
        <table className={styles.grid} aria-labelledby={labelId} data-testid="worklog-calendar-grid">
          <thead>
            <tr>
              {copy.columnsShort.map((short, i) => (
                <th key={short} scope="col">
                  <span aria-hidden="true">{short}</span>
                  <span className="sr-only">{copy.columnsFull[i]}</span>
                </th>
              ))}
              <th scope="col" className={styles.weekCol}>
                {copy.weekTotal}
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.from} data-testid="worklog-calendar-week" data-from={row.from}>
                {row.cells.map((cell) =>
                  cell.kind === "out" ? (
                    <td key={cell.date} className={styles.out} />
                  ) : (
                    <DayCell key={cell.date} cell={cell} disabled={refreshing} busy={saving.includes(cell.date)} onToggle={onToggle} />
                  ),
                )}
                <td className={styles.weekCol}>
                  {row.totalText === null ? null : (
                    <span data-testid="worklog-calendar-week-total" data-seconds={String(row.totalSeconds)}>
                      {row.totalText}
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className={styles.legend} data-testid="worklog-calendar-legend">
        <p className={`${styles.muted} t-meta`}>
          {copy.legendRule} <span data-testid="worklog-calendar-tz-note">{copy.tzNote}</span>
        </p>
        <ul className={styles.legendList} aria-label={copy.legendList}>
          {LEGEND.map((s) => (
            <li key={s} className={s === "ok" ? styles.legendOk : undefined}>
              <StatusLabel status={s}>{copy.status[s]}</StatusLabel>
              <span className={`${styles.muted} t-meta`}>{copy.legend[s]}</span>
            </li>
          ))}
        </ul>
        {calendar.view === "month" ? (
          <p className={`${styles.muted} t-meta`} data-testid="worklog-calendar-week-note">
            {copy.weekNote}
          </p>
        ) : null}
      </div>
    </section>
  );
}
