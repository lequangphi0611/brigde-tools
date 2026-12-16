import { useEffect } from "react";
import { JaTag } from "../../../../shared/ui/JaTag.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { issuePanelNav, PanelRowLink } from "../issue-reader/index.ts";
import type { IssueRowDto } from "./api.ts";
import { useMarkIssueRead } from "../unread/index.ts";
import { pinErrorText } from "./inbox-pin.ts";
import { RowMarkReadButton } from "./RowMarkReadButton.tsx";
import { RowPinButton } from "./RowPinButton.tsx";
import { useInboxPin, type InboxPinEvents } from "./use-inbox-pin.ts";
import styles from "./IssueRow.module.css";

interface IssueRowProps {
  readonly row: IssueRowDto;
  /** Giờ trên dòng đã định dạng (108 D-6): chữ hiện và `title` (ngày giờ đầy đủ, hoặc không có). */
  readonly time: { readonly text: string; readonly title: string | null };
  /** Search hiện tại của `/` (giữ bộ lọc khi mở panel). */
  readonly search: object;
  /** Dòng đang mở trong panel (027). */
  readonly panelCurrent: boolean;
  /** Panel đang mở (dòng nào cũng được): bấm dòng thì đổi issue bằng `replace` (112 D-3). */
  readonly panelOpen: boolean;
  /** Báo trang lúc Ghim / Bỏ ghim (trả focus khi dòng đổi khối, 111). */
  readonly pinEvents?: InboxPinEvents;
}

/**
 * Một dòng của danh sách: title (Việt, hoặc Nhật khi chưa dịch) + meta; link phủ gần cả dòng sang trang issue.
 * Dòng chưa đọc có chấm (kèm chữ cho trình đọc màn hình). Vùng `.action` ở mép phải, ngoài `<a>`: nút đánh dấu đã đọc (dòng chưa đọc)
 * rồi nút Ghim (mọi dòng, 111); câu lỗi của hai nút là anh em sau vùng đó.
 */
export function IssueRow({ row, time, search, panelCurrent, panelOpen, pinEvents }: IssueRowProps) {
  const mark = useMarkIssueRead();
  const pin = useInboxPin(row.id, pinEvents);
  const { reset: resetMark } = mark;
  // Dòng đã đọc (bằng nút hay nơi khác) thì bỏ lỗi đánh dấu cũ, như khi nút còn tự giữ mutation.
  useEffect(() => {
    if (!row.unread) resetMark();
  }, [row.unread, resetMark]);
  const label = row.repo !== null && row.number !== null ? `${row.repo}#${row.number}` : null;
  const titleClass = `${styles.title} ${row.unread ? "t-body-strong" : "t-body"}`;
  return (
    <li className={styles.row} data-testid="issue-row" data-issue-id={row.id} {...(panelCurrent ? { "data-panel-current": "true" } : {})}>
      <PanelRowLink {...issuePanelNav("/", search, row.id, { panelOpen })} panelCurrent={panelCurrent} className={styles.link}>
        <span className={styles.dotCell}>
          {row.unread ? (
            <span className={styles.dot} data-testid="issue-row-unread">
              <span className="sr-only">Chưa đọc</span>
            </span>
          ) : null}
        </span>
        {row.titleTranslation ? (
          <span className={titleClass} lang="vi">{row.titleTranslation.text}</span>
        ) : (
          <span className={titleClass}>
            <JaTag />
            <span lang="ja">{row.titleSource}</span>
          </span>
        )}
        <span className={`${styles.meta} t-meta`}>
          {row.closed ? <StatusBadge tone="neutral" data-testid="issue-row-closed">Đã đóng</StatusBadge> : null}
          {label ? <span>{label}</span> : null}
          {label ? <span aria-hidden="true">·</span> : null}
          <time dateTime={row.ghUpdatedAt} {...(time.title !== null ? { title: time.title } : {})}>{time.text}</time>
        </span>
      </PanelRowLink>
      <div className={styles.action}>
        {row.unread ? <RowMarkReadButton busy={mark.isPending} onMark={() => mark.mutate({ issueId: row.id, upTo: row.lastTranslatedAt })} /> : null}
        <RowPinButton pinned={row.pinned} busy={pin.pending} onToggle={pin.toggle} />
      </div>
      {row.unread && mark.isError && !mark.isPending ? (
        <p className={`${styles.error} t-meta`} role="status" data-testid="issue-row-mark-error">Không đánh dấu được, hãy thử lại.</p>
      ) : null}
      {pin.failed !== null ? (
        <p className={`${styles.error} t-meta`} role="status" data-testid="issue-row-pin-error">{pinErrorText(pin.failed.next)}</p>
      ) : null}
    </li>
  );
}
