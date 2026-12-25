import type { MouseEvent } from "react";
import { Link } from "@tanstack/react-router";
import type { ChatMessageDto, ChatTableDto } from "./api.ts";
import { copy } from "./chat-copy.ts";
import { openDraftDate, tableRowView, tableTotalText } from "./chat-logic.ts";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import styles from "./ChatPanel.module.css";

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
  return (
    <div className={styles.tableBlock} data-testid="worklog-chat-table">
      <div className={styles.tableScroll} role="region" aria-label={copy.table.region} tabIndex={0}>
        <table className={styles.table} aria-label={copy.table.label(message.createdTime)}>
          <colgroup>
            <col className={styles.cDate} />
            <col className={styles.cTicket} />
            <col className={styles.cRef} />
            <col className={styles.cDuration} />
            <col />
            <col className={styles.cStatus} />
          </colgroup>
          <thead>
            <tr>
              <th scope="col">{c.date}</th>
              <th scope="col">{c.ticket}</th>
              <th scope="col">{c.ref}</th>
              <th scope="col" className={styles.right}>
                {c.duration}
              </th>
              <th scope="col">{c.description}</th>
              <th scope="col">{c.status}</th>
            </tr>
          </thead>
          <tbody>
            {table.rows.map((row) => {
              const v = tableRowView(row);
              return (
                <tr
                  key={`${row.entryId}-${row.change}`}
                  className={styles.tableRow}
                  data-testid="worklog-chat-table-row"
                  data-change={row.change}
                  data-entry-id={String(row.entryId)}
                  {...(row.ticketSource !== null ? { "data-ticket-source": row.ticketSource } : {})}
                >
                  <td className={styles.num}>{v.date}</td>
                  <td>
                    <span className={styles.mono}>{v.ticket}</span>
                    {v.outside ? <span className={styles.badgeGap}><StatusBadge tone="warning">{copy.table.outside}</StatusBadge></span> : null}
                  </td>
                  <td className={`${styles.mono} ${styles.ref}`}>{v.ref}</td>
                  <td className={`${styles.num} ${styles.right}`}>{v.duration === null ? <span className={styles.warning}>{copy.table.missing}</span> : v.duration}</td>
                  <td className={styles.description}>{v.description}</td>
                  <td>
                    <span data-testid="worklog-chat-table-status">{v.status}</span>
                    {v.suffix !== null ? <span className={`${styles.muted} ${styles.suffix}`}> {v.suffix}</span> : null}
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            {table.totals.map((t) => (
              <tr
                key={t.date}
                className={styles.totalRow}
                data-testid="worklog-chat-table-total"
                data-date={t.date}
                data-draft-minutes={String(t.draftMinutes)}
                {...(t.loggedSeconds !== null ? { "data-logged-seconds": String(t.loggedSeconds) } : {})}
              >
                <td colSpan={6}>{tableTotalText(t)}</td>
              </tr>
            ))}
          </tfoot>
        </table>
      </div>
      <div className={styles.tableFoot}>
        <span className={`${styles.muted} t-meta`}>{copy.table.snapshot(message.createdTime)}</span>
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
