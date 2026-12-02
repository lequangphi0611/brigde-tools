import { Link } from "@tanstack/react-router";
import { formatTime } from "../../../../shared/lib/format-time.ts";
import { JaTag } from "../../../../shared/ui/JaTag.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import type { IssueRowDto } from "./api.ts";
import styles from "./IssueRow.module.css";

interface IssueRowProps {
  readonly row: IssueRowDto;
  readonly now: Date;
}

/** Một dòng của danh sách: title (Việt, hoặc Nhật khi chưa dịch) + meta, cả dòng là link sang trang issue. */
export function IssueRow({ row, now }: IssueRowProps) {
  const label = row.repo !== null && row.number !== null ? `${row.repo}#${row.number}` : null;
  return (
    <li className={styles.row} data-testid="issue-row" data-issue-id={row.id}>
      <Link to="/issues/$id" params={{ id: row.id }} className={styles.link}>
        {row.titleTranslation ? (
          <span className={`${styles.title} t-body`} lang="vi">{row.titleTranslation.text}</span>
        ) : (
          <span className={`${styles.title} t-body`}>
            <JaTag />
            <span lang="ja">{row.titleSource}</span>
          </span>
        )}
        <span className={`${styles.meta} t-meta`}>
          {row.closed ? <StatusBadge tone="neutral" data-testid="issue-row-closed">Đã đóng</StatusBadge> : null}
          {label ? <span>{label}</span> : null}
          {label ? <span aria-hidden="true">·</span> : null}
          <time dateTime={row.ghUpdatedAt}>{formatTime(row.ghUpdatedAt, now)}</time>
        </span>
      </Link>
    </li>
  );
}
