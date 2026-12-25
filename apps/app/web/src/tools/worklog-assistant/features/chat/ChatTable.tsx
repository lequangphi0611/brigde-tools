import type { MouseEvent } from "react";
import { Link } from "@tanstack/react-router";
import type { ChatMessageDto, ChatTableDto } from "./api.ts";
import { copy } from "./chat-copy.ts";
import { openDraftDate, tableRowView, tableTotalText } from "./chat-logic.ts";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import styles from "./ChatPanel.module.css";
import { useScrollable } from "./use-scrollable.ts";

interface ChatTableProps {
  readonly message: ChatMessageDto;
  readonly table: ChatTableDto;
  /** Bảng nháp còn thay đổi chưa lưu: link "Xem nháp hiện tại" khoá (UI-5 làm rõ 9). */
  readonly linkLocked: boolean;
}

/**
 * Bảng trong chat (095 D-8 bước 7, UI-1): ảnh chụp lúc AI trả lời, không cập nhật về sau. Sáu cột; dòng thêm/sửa tô sáng, dòng đã xoá chữ
 * muted; mỗi ngày bị chạm một dòng Tổng ở `tfoot` (ô gộp, không phải tiêu đề cột). Dưới bảng: giờ chụp + link "Xem nháp hiện tại".
 */
export function ChatTable({ message, table, linkLocked }: ChatTableProps) {
  const c = copy.table.columns;
  const date = openDraftDate(message);
  const scroll = useScrollable();
  return (
    <div className={styles.tableBlock} data-testid="worklog-chat-table">
      {/* 191 B5: hàng thành lưới khi khung hẹp (đổi `display`) nên ghi rõ role của bảng. */}
      <div className={styles.tableScroll} role="group" aria-label={copy.table.label(message.createdTime)} {...scroll}>
        <table className={styles.table} role="table" aria-label={copy.table.label(message.createdTime)}>
          <colgroup>
            <col className={styles.cDate} />
            <col className={styles.cTicket} />
            <col className={styles.cRef} />
            <col className={styles.cDuration} />
            <col />
            <col className={styles.cStatus} />
          </colgroup>
          <thead role="rowgroup">
            <tr role="row">
              <th scope="col" role="columnheader">{c.date}</th>
              <th scope="col" role="columnheader">{c.ticket}</th>
              <th scope="col" role="columnheader">{c.ref}</th>
              <th scope="col" role="columnheader" className={styles.right}>
                {c.duration}
              </th>
              <th scope="col" role="columnheader">{c.description}</th>
              <th scope="col" role="columnheader">{c.status}</th>
            </tr>
          </thead>
          <tbody role="rowgroup">
            {table.rows.map((row) => {
              const v = tableRowView(row);
              return (
                <tr
                  key={`${row.entryId}-${row.change}`}
                  className={styles.tableRow}
                  role="row"
                  data-testid="worklog-chat-table-row"
                  data-change={row.change}
                  data-entry-id={String(row.entryId)}
                  {...(row.ticketSource !== null ? { "data-ticket-source": row.ticketSource } : {})}
                >
                  <td role="cell" className={styles.num}>{v.date}</td>
                  <td role="cell">
                    <span className={styles.mono}>{v.ticket}</span>
                    {v.outside ? <span className={styles.badgeGap}><StatusBadge tone="warning">{copy.table.outside}</StatusBadge></span> : null}
                  </td>
                  <td role="cell" className={`${styles.mono} ${styles.ref}`}>{v.ref}</td>
                  <td role="cell" className={`${styles.num} ${styles.right}`}>{v.duration === null ? <span className={styles.warning}>{copy.table.missing}</span> : v.duration}</td>
                  <td role="cell" className={styles.description}>{v.description}</td>
                  <td role="cell">
                    <span data-testid="worklog-chat-table-status">{v.status}</span>
                    {/* 190 B9 / 191 B5: dấu "·" dính với chữ trước, hết chỗ thì xuống dòng sau dấu. */}
                    {v.suffix !== null ? <span className={styles.muted}>{`\u00a0${v.suffix}`}</span> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot role="rowgroup">
            {table.totals.map((t) => (
              <tr
                key={t.date}
                className={styles.totalRow}
                role="row"
                data-testid="worklog-chat-table-total"
                data-date={t.date}
                data-draft-minutes={String(t.draftMinutes)}
                {...(t.loggedSeconds !== null ? { "data-logged-seconds": String(t.loggedSeconds) } : {})}
              >
                <td role="cell" colSpan={6}>{tableTotalText(t)}</td>
              </tr>
            ))}
          </tfoot>
        </table>
      </div>
      <div className={styles.tableFoot}>
        <span className="t-meta">{copy.table.snapshot(message.createdTime)}</span>
        {date !== null ? (
          <Link
            to="/worklog-assistant/chat"
            search={{ date }}
            className={`${styles.link} t-meta`}
            data-testid="worklog-chat-table-open-draft"
            {...(linkLocked ? { "aria-disabled": "true", onClick: (e: MouseEvent) => e.preventDefault() } : {})}
          >
            {copy.table.openDraft}
          </Link>
        ) : null}
      </div>
    </div>
  );
}
