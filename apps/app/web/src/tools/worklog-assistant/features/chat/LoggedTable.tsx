import { useId } from "react";
import { TruncatedText } from "../../../../shared/ui/TruncatedText.tsx";
import type { LoggedTableDto } from "./api.ts";
import { copy } from "./chat-copy.ts";
import { loggedRowView, loggedTotalText, loggedTruncatedText } from "./chat-logic.ts";
import styles from "./ChatPanel.module.css";
import { useScrollable } from "./use-scrollable.ts";

interface LoggedTableProps {
  readonly table: LoggedTableDto;
  /** `HH:mm` của tin AI: giờ chụp (101 UI-5 làm rõ 6). */
  readonly createdTime: string;
}

/**
 * Bảng worklog đã log trong tin câu hỏi (101 D-5, UI-1): chỉ xem, ảnh chụp lúc trả lời. Sáu cột (không cột Tham chiếu); ticket là link Jira
 * mở tab mới (tên truy cập là khoá, "mở tab mới" qua `aria-describedby`); dòng Tổng ở `tfoot` là ô gộp `td`, không phải tiêu đề cột.
 * Dưới bảng: ghi chú cắt (khi `shown < count`) và giờ chụp. Không có link "Xem nháp hiện tại".
 * Ô "Tiêu đề ticket" (113): summary rồi description một dòng + tooltip (`TruncatedText`, chỉ khi có); không thêm cột.
 */
export function LoggedTable({ table, createdTime }: LoggedTableProps) {
  const newTabId = useId();
  const c = copy.logged.columns;
  const truncated = loggedTruncatedText(table);
  const scroll = useScrollable();
  return (
    <div className={styles.tableBlock}>
      <span id={newTabId} className="sr-only">
        {copy.logged.newTab}
      </span>
      <div className={styles.tableScroll} role="group" aria-label={copy.logged.label(createdTime)} {...scroll}>
        <table className={`${styles.table} ${styles.loggedTable}`} role="table" aria-label={copy.logged.label(createdTime)} data-testid="worklog-chat-logged-table">
          <colgroup>
            <col className={styles.cDate} />
            <col className={styles.cStart} />
            <col className={styles.cLoggedTicket} />
            <col className={styles.cDuration} />
            <col />
            <col className={styles.cLoggedStatus} />
          </colgroup>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">{c.date}</th>
              <th scope="col" role="columnheader">{c.start}</th>
              <th scope="col" role="columnheader">{c.ticket}</th>
              <th scope="col" role="columnheader" className={styles.right}>
                {c.duration}
              </th>
              <th scope="col" role="columnheader">{c.summary}</th>
              <th scope="col" role="columnheader">{c.status}</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {table.rows.map((row, i) => {
              const v = loggedRowView(row);
              return (
                <tr key={`${i}-${row.issueKey}`} role="row" data-testid="worklog-chat-logged-row" data-date={row.date} data-issue-key={row.issueKey} data-seconds={String(row.seconds)}>
                  <td role="cell" className={styles.num}>{v.date}</td>
                  <td role="cell" className={styles.num}>{v.start}</td>
                  <td role="cell">
                    <a className={`${styles.link} ${styles.mono}`} href={row.issueUrl} target="_blank" rel="noopener noreferrer" aria-describedby={newTabId}>
                      {v.ticket}
                    </a>
                  </td>
                  <td role="cell" className={`${styles.num} ${styles.right}`}>{v.duration}</td>
                  <td role="cell" className={styles.description}>
                    <div className={styles.summaryCell}>
                      <span>{v.summary}</span>
                      {v.description === null ? null : <TruncatedText text={v.description} testId="worklog-chat-logged-description" />}
                    </div>
                  </td>
                  <td role="cell">
                    <span data-testid="worklog-chat-logged-status">{v.status}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot role="rowgroup">
            <tr role="row" className={styles.totalRow} data-testid="worklog-chat-logged-total" data-total-seconds={String(table.totalSeconds)} data-count={String(table.count)}>
              <td role="cell" colSpan={6}>{loggedTotalText(table)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      <p className={`${styles.snapshot} t-meta`}>
        {truncated !== null ? (
          <span data-testid="worklog-chat-logged-truncated" data-shown={String(table.shown)} data-count={String(table.count)}>
            {truncated}{" "}
          </span>
        ) : null}
        {copy.logged.snapshot(createdTime)}
      </p>
    </div>
  );
}
