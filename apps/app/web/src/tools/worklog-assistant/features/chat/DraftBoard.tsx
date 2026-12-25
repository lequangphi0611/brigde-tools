import { Link } from "@tanstack/react-router";
import { useId, type ReactNode } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconChevronLeft, IconChevronRight, IconExternal, IconRetry } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { TruncatedText } from "../../../../shared/ui/TruncatedText.tsx";
import { dayCopy, errorCopyOf, formatWorklogDuration, type DayRead } from "../day/index.ts";
import type { BoardNavView, BoardTotalView } from "./board-logic.ts";
import { copy } from "./chat-copy.ts";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import styles from "./DraftBoard.module.css";

interface DraftBoardProps {
  readonly date: string | null;
  readonly nav: BoardNavView;
  readonly onGo: (date: string) => void;
  /** `null` khi chưa có form (đang tải, lỗi, ngày sai): không có dòng Tổng. */
  readonly total: BoardTotalView | null;
  readonly logged: DayRead | undefined;
  readonly loggedFetching: boolean;
  readonly onLoggedRetry: () => void;
  /** Khối Nháp (form hoặc trạng thái tải/lỗi). */
  readonly children: ReactNode;
}

/**
 * Cột Bảng ngày (095 UI-1): thanh ngày (mũi tên ngày trước/sau, h2 nhãn ngày, "Hôm nay" khi ở ngày khác; không ô chọn ngày), dòng Tổng live
 * (đã log + nháp, do code tính) + dòng chi tiết, khối Đã log trên Jira (chỉ đọc, câu lỗi của 090), rồi khối Nháp.
 */
export function DraftBoard({ date, nav, onGo, total, logged, loggedFetching, onLoggedRetry, children }: DraftBoardProps) {
  const labelId = useId();
  const loggedId = useId();
  return (
    <section className={styles.board} aria-labelledby={labelId} data-testid="worklog-board" {...(date !== null ? { "data-date": date } : {})}>
      <div className={styles.bar}>
        <h2 className={`${styles.label} t-title-section`} id={labelId} data-testid="worklog-board-label">
          <span>{nav.label}</span>
          {nav.isToday ? (
            <StatusBadge tone="accent" data-testid="worklog-board-today-mark">{copy.board.today}</StatusBadge>
          ) : null}
        </h2>
        <div className={styles.controls} role="group" aria-label={copy.board.barGroup}>
          <Button variant="ghost" aria-label={copy.board.prev} data-testid="worklog-board-prev" disabled={!nav.prev.enabled} onClick={() => nav.prev.enabled && onGo(nav.prev.date)}>
            <IconChevronLeft size={16} />
          </Button>
          <Button variant="ghost" aria-label={copy.board.next} data-testid="worklog-board-next" disabled={!nav.next.enabled} onClick={() => nav.next.enabled && onGo(nav.next.date)}>
            <IconChevronRight size={16} />
          </Button>
        </div>
        {nav.isToday ? null : (
          <span className={styles.todayBtn}>
            <Button variant="secondary" data-testid="worklog-board-today" disabled={!nav.today.enabled} onClick={() => nav.today.enabled && onGo(nav.today.date)}>
              {copy.board.today}
            </Button>
          </span>
        )}
        {nav.lockedByDirty ? (
          <p className={`${styles.hint} t-meta`} data-testid="worklog-board-nav-hint">
            {copy.board.navHint}
          </p>
        ) : null}
      </div>

      {total !== null ? (
        <div className={styles.totalBlock}>
          <p
            className={styles.total}
            data-testid="worklog-board-total"
            data-draft-minutes={String(total.draftMinutes)}
            {...(total.loggedSeconds !== null ? { "data-logged-seconds": String(total.loggedSeconds) } : {})}
          >
            {total.total}
          </p>
          <p className={`${styles.muted} t-meta`} data-testid="worklog-board-total-detail">
            {total.detail}
          </p>
        </div>
      ) : null}

      <section className={styles.block} aria-labelledby={loggedId} data-testid="worklog-board-logged">
        <div className={styles.blockHead}>
          <h3 className={`${styles.blockTitle} t-body-strong`} id={loggedId}>
            {copy.board.logged.heading}
          </h3>
          {logged?.kind === "ok" && !loggedFetching ? <span className={`${styles.muted} t-meta`}>{dayCopy.readAt(logged.day.readTime)}</span> : null}
        </div>
        <LoggedBody read={loggedFetching ? undefined : logged} labelledBy={loggedId} onRetry={onLoggedRetry} />
      </section>

      {children}
    </section>
  );
}

function LoggedBody({ read, labelledBy, onRetry }: { readonly read: DayRead | undefined; readonly labelledBy: string; readonly onRetry: () => void }) {
  const newTabId = useId();
  if (read === undefined) {
    return (
      <p className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="worklog-board-logged-loading">
        {dayCopy.loading}
      </p>
    );
  }
  if (read.kind === "connection") {
    const text = dayCopy.connection[read.reason];
    return (
      <Notice
        variant={read.reason === "needs_reentry" ? "warning" : "default"}
        role="note"
        flush
        testId="worklog-board-logged-notice"
        data-reason={read.reason}
        title={text.title}
        actions={
          <Link to="/worklog-assistant" className={`${styles.link} t-ui`} data-testid="worklog-board-connect-link">
            {dayCopy.connectLink}
          </Link>
        }
      >
        <p>{text.body}</p>
      </Notice>
    );
  }
  if (read.kind === "failed") {
    const text = errorCopyOf(read.failure);
    return (
      <Notice
        variant="error"
        role="note"
        flush
        testId="worklog-board-logged-notice"
        data-reason="read_failed"
        data-error={read.failure.kind}
        title={text.title}
        actions={
          <Button variant="secondary" data-testid="worklog-board-logged-retry" onClick={onRetry}>
            <IconRetry />
            {dayCopy.retry}
          </Button>
        }
      >
        <p>{text.body}</p>
      </Notice>
    );
  }
  // `invalid_date`: Notice ngày sai nằm ở khối Nháp.
  if (read.kind === "invalid_date") return null;
  if (read.day.worklogs.length === 0) {
    return (
      <p className={`${styles.muted} t-body`} data-testid="worklog-board-logged-empty">
        {dayCopy.empty}
      </p>
    );
  }
  return (
    <div className={styles.tableScroll} role="region" aria-label={copy.board.loggedRegion} tabIndex={0}>
      <span id={newTabId} className="sr-only">
        {dayCopy.newTab}
      </span>
      <table className={styles.table} aria-labelledby={labelledBy}>
        <colgroup>
          <col className={styles.cStart} />
          <col />
          <col className={styles.cDuration} />
        </colgroup>
        <thead>
          <tr>
            <th scope="col">{dayCopy.columns.start}</th>
            <th scope="col">{dayCopy.columns.ticket}</th>
            <th scope="col" className={styles.right}>
              {dayCopy.columns.duration}
            </th>
          </tr>
        </thead>
        <tbody>
          {read.day.worklogs.map((w) => (
            <tr key={w.id} data-testid="worklog-board-logged-row" data-worklog-id={w.id}>
              <td className={styles.num}>{w.startTime}</td>
              <td>
                <div className={styles.ticketCell}>
                  <span className={styles.ticket}>
                    <a className={styles.issue} href={w.issueUrl} target="_blank" rel="noopener noreferrer" aria-describedby={newTabId}>
                      {w.issueKey}
                      <IconExternal />
                    </a>
                    {w.issueSummary === null ? null : (
                      <span className={styles.summary} title={w.issueSummary}>
                        {w.issueSummary}
                      </span>
                    )}
                  </span>
                  {w.description === undefined ? null : <TruncatedText text={w.description} testId="worklog-board-logged-description" />}
                </div>
              </td>
              <td className={`${styles.num} ${styles.right}`}>{formatWorklogDuration(w.timeSpentSeconds)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
