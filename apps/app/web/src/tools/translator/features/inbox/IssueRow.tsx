import { JaTag } from "../../../../shared/ui/JaTag.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { issuePanelNav, PanelRowLink } from "../issue-reader/index.ts";
import type { IssueRowDto } from "./api.ts";
import { RowMarkReadButton } from "./RowMarkReadButton.tsx";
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
}

/**
 * Một dòng của danh sách: title (Việt, hoặc Nhật khi chưa dịch) + meta; link phủ gần cả dòng sang trang issue.
 * Dòng chưa đọc có chấm (kèm chữ cho trình đọc màn hình) và nút đánh dấu đã đọc ở mép phải, nằm ngoài `<a>`.
 */
export function IssueRow({ row, time, search, panelCurrent, panelOpen }: IssueRowProps) {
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
      {row.unread ? <RowMarkReadButton issueId={row.id} lastTranslatedAt={row.lastTranslatedAt} /> : null}
    </li>
  );
}
