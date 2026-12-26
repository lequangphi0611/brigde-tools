import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { copy } from "./day-copy.ts";
import type { DraftBlockView } from "./day-drafts-logic.ts";
import styles from "./WorklogDayPage.module.css";

interface DayDraftsProps {
  readonly view: Exclude<DraftBlockView, { readonly kind: "hidden" }>;
  /** Ngày của khối (link "Sửa nháp"). */
  readonly date: string;
  readonly onRetry: () => void;
  /** Mở hộp log của ngày này; vắng (chưa kết nối Jira) thì không có nút. */
  readonly onLog?: () => void;
}

/**
 * Khối "Nháp chưa log" (130 mục UI; 192: khối duy nhất có nền): chỉ xem (D-4: không ô nhập, không nút trong bảng), một dòng tổng nháp riêng khỏi giờ
 * đã log trên Jira, "Sửa nháp" sang trang soạn của cùng ngày, "Log lên Jira" mở hộp kiểm và xác nhận tại chỗ. Đọc lỗi → câu lỗi + "Thử lại" (nút duy nhất có thể có trong khối, chỉ ở trạng thái lỗi).
 */
export function DayDrafts({ view, date, onRetry, onLog }: DayDraftsProps) {
  const titleId = useId();
  const listProps =
    view.kind === "list" ? { "data-count": String(view.rows.length), "data-minutes": String(view.minutes) } : { "data-state": "error" };
  return (
    <section className={`${styles.block} ${styles.draftsBlock}`} aria-labelledby={titleId} data-testid="worklog-day-drafts" data-date={date} {...listProps}>
      <div className={styles.draftsHead}>
        <h3 className={`${styles.draftsTitle} t-title-section`} id={titleId}>
          {copy.drafts.title}
        </h3>
        <Link
          to="/worklog-assistant/chat"
          search={{ date }}
          // 192: ở màn hẹp trang soạn đưa thẳng tới khối Nháp (`chat/board-focus.ts`).
          state={{ worklogBoardFocus: true }}
          className={`${styles.draftsLink} t-ui`}
          data-testid="worklog-day-drafts-link"
        >
          {copy.drafts.openLink}
        </Link>
        {view.kind === "list" && onLog !== undefined ? (
          <Button variant="primary" data-testid="worklog-day-drafts-log" onClick={onLog}>
            {copy.drafts.log}
          </Button>
        ) : null}
      </div>
      {view.kind === "error" ? (
        <div className={styles.draftsError}>
          <p className="t-body" role="alert" data-testid="worklog-day-drafts-error">
            {copy.drafts.error}
          </p>
          <Button variant="secondary" data-testid="worklog-day-drafts-retry" onClick={onRetry}>
            {copy.retry}
          </Button>
        </div>
      ) : (
        <>
          <p className={`${styles.draftsLine} t-meta`}>
            <strong data-testid="worklog-day-drafts-total" data-minutes={String(view.minutes)}>
              {view.total}
            </strong>{" "}
            <span data-testid="worklog-day-drafts-note">{copy.drafts.note}</span>
            {view.missing > 0 ? (
              <>
                {" "}
                <span className={styles.warn} data-testid="worklog-day-drafts-missing" data-count={String(view.missing)}>
                  {copy.drafts.missing(view.missing)}
                </span>
              </>
            ) : null}
          </p>
          <div className={styles.tableScroll} role="region" aria-label={copy.draftsRegion} tabIndex={0}>
            <table className={`${styles.table} ${styles.draftsTable}`} aria-labelledby={titleId} data-testid="worklog-day-drafts-list">
              <colgroup>
                <col className={styles.cDraftTicket} />
                <col className={styles.cDraftRef} />
                <col />
                <col className={styles.cDuration} />
              </colgroup>
              <thead className={styles.thead}>
                <tr>
                  <th scope="col">{copy.drafts.columns.ticket}</th>
                  <th scope="col">{copy.drafts.columns.ref}</th>
                  <th scope="col">{copy.drafts.columns.description}</th>
                  <th scope="col" className={styles.right}>
                    {copy.drafts.columns.duration}
                  </th>
                </tr>
              </thead>
              <tbody>
                {view.rows.map((r) => (
                  <tr key={r.id} className={styles.row} data-testid="worklog-day-draft-row" data-entry-id={String(r.id)}>
                    <td className={`${styles.cell} ${styles.draftTicket} t-body`} data-testid="worklog-day-draft-ticket">
                      {r.ticket}
                    </td>
                    <td className={`${styles.cell} ${styles.oneLine} t-body`} title={r.ref} data-testid="worklog-day-draft-ref">
                      {r.ref}
                    </td>
                    <td className={`${styles.cell} ${styles.oneLine} t-body`} title={r.description} data-testid="worklog-day-draft-description">
                      {r.description}
                    </td>
                    <td
                      className={`${styles.cell} ${styles.num} ${styles.right} ${r.minutes === null ? styles.warn : ""} t-body`}
                      data-testid="worklog-day-draft-duration"
                      {...(r.minutes === null ? {} : { "data-minutes": String(r.minutes) })}
                    >
                      {r.duration}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}
