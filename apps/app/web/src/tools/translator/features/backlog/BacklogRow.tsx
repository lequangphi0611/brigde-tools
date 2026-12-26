import { useId } from "react";
import { formatTime } from "../../../../shared/lib/format-time.ts";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconWarn } from "../../../../shared/ui/Icons.tsx";
import { JaTag } from "../../../../shared/ui/JaTag.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { copyRoleOf, hostOfUrl } from "../../shared/github-hint.ts";
import { issuePanelNav, PanelRowLink } from "../issue-reader/index.ts";
import type { BacklogRowDto } from "./api.ts";
import { loadErrorCopy, rowTags, rowTitle, type LoadErrorCode } from "./backlog-labels.ts";
import { assignedAttr, assigneesLabel } from "./backlog-filter-logic.ts";
import styles from "./BacklogRow.module.css";

interface BacklogRowProps {
  readonly row: BacklogRowDto;
  readonly now: Date;
  /** Search hiện tại của `/backlog` (giữ bộ lọc khi mở panel). */
  readonly search: object;
  /** Dòng đang mở trong panel (027). */
  readonly panelCurrent: boolean;
  /** Panel đang mở (dòng nào cũng được): bấm title thì đổi issue bằng `replace` (112 D-3). */
  readonly panelOpen: boolean;
  /** Dòng này đang tải nội dung. */
  readonly pending: boolean;
  /** Có dòng nào đang tải (các nút khác bị khoá). */
  readonly busy: boolean;
  readonly failure: { readonly code: LoadErrorCode; readonly reason?: string } | null;
  readonly onLoad: (issueId: string) => void;
}

/**
 * Một dòng backlog (023): số issue đứng đầu + title (link khi đã tải nội dung), nhãn, (134) Status và người được assign, (135) label, thời điểm cập nhật, nút "Tải nội
 * dung" khi chỉ có mốc. 117: dòng của
 * member giống admin (nút "Tải nội dung" mức `scoped`); chỉ câu lỗi theo vai trò.
 */
export function BacklogRow({ row, now, search, panelCurrent, panelOpen, pending, busy, failure, onLoad }: BacklogRowProps) {
  const isAdmin = useIsAdmin();
  const titleId = useId();
  const title = rowTitle(row);
  const copy = failure ? loadErrorCopy(failure.code, failure.reason, hostOfUrl(row.url ?? ""), copyRoleOf(isAdmin)) : null;
  const fullTitle = title.kind === "no-card" ? undefined : title.kind === "link" && title.vi !== null ? `${title.vi}\n${title.ja}` : title.ja;
  const assignees = assigneesLabel(row.assignees);
  // 190 A18: dòng đã tải mà chỉ có tiêu đề Nhật nói vì sao; dòng chưa tải đã có nhãn "Chỉ có mốc".
  const untranslated = title.kind === "link" && title.vi === null;

  return (
    <li className={styles.row} data-testid="backlog-row" data-issue-id={row.id} data-loaded={String(row.contentsLoaded)} data-closed={String(row.closedOnBoard)} data-listening={String(row.listening)} data-assigned={assignedAttr(row.assignees)} {...(row.status !== null ? { "data-status": row.status } : {})} {...(panelCurrent ? { "data-panel-current": "true" } : {})}>
      <span className={`${styles.number} t-ui`}>{row.number !== null ? <span data-testid="backlog-row-number">{`#${row.number}`}</span> : null}</span>
      <span className={`${styles.status} t-label`}>{row.status !== null ? <span data-testid="backlog-row-status">{row.status}</span> : null}</span>
      <div className={styles.title} id={titleId}>
        {title.kind === "no-card" ? (
          <span className={`${styles.muted} t-body`} data-testid="backlog-row-no-card">
            Chưa có thông tin, chờ lần quét sau
          </span>
        ) : title.kind === "link" ? (
          <PanelRowLink {...issuePanelNav("/backlog", search, row.id, { panelOpen })} panelCurrent={panelCurrent} className={styles.titleLink} data-testid="backlog-row-title" {...(fullTitle !== undefined ? { title: fullTitle } : {})}>
            {title.vi !== null ? (
              <>
                <span className={`${styles.line} t-body-strong`} lang="vi">{title.vi}</span>
                <span className={`${styles.line} ${styles.sub} t-meta`}>
                  <JaTag />
                  <span lang="ja">{title.ja}</span>
                </span>
              </>
            ) : (
              <span className={`${styles.line} t-body`}>
                <JaTag />
                <span lang="ja">{title.ja}</span>
              </span>
            )}
          </PanelRowLink>
        ) : (
          <span className={styles.titleLink} data-testid="backlog-row-title" {...(fullTitle !== undefined ? { title: fullTitle } : {})}>
            <span className={`${styles.line} t-body`}>
              <JaTag />
              <span lang="ja">{title.ja}</span>
            </span>
          </span>
        )}
      </div>
      <div className={`${styles.meta} t-meta`}>
        {untranslated ? (
          <span className={styles.untranslated} data-testid="backlog-row-untranslated">Chưa dịch</span>
        ) : null}
        {rowTags(row).map((t) => (
          <StatusBadge key={t.tag} tone="neutral" data-testid="backlog-row-tag" data-tag={t.tag}>
            {t.label}
          </StatusBadge>
        ))}
        {row.labels !== null && row.labels.length > 0 ? (
          <span className={styles.labels} data-testid="backlog-row-labels">
            {row.labels.map((name) => (
              <StatusBadge key={name} tone="neutral" data-testid="backlog-row-label">
                {name}
              </StatusBadge>
            ))}
          </span>
        ) : null}
        {!row.contentsLoaded ? (
          <Button variant="secondary" data-testid="backlog-load" aria-describedby={titleId} disabled={busy} {...(pending ? { "aria-busy": "true" as const } : {})} onClick={() => onLoad(row.id)}>
            {pending ? "Đang tải…" : "Tải nội dung"}
          </Button>
        ) : null}
      </div>
      <span className={`${styles.assignees} t-meta`}>{assignees !== null ? <span data-testid="backlog-row-assignees">{assignees}</span> : null}</span>
      {/* 190 A6: repo và giờ đi cùng nhau; 191 A4: cột riêng ở mép phải, luôn ở hàng đầu. */}
      <span className={`${styles.tail} t-meta`}>
        {row.repo !== null ? <span className={styles.repo} title={row.repo} data-testid="backlog-row-repo">{row.repo}</span> : null}
        <time dateTime={row.updatedAt}>{formatTime(row.updatedAt, now)}</time>
      </span>
      {failure && copy ? (
        <div className={styles.error} role="alert" data-testid="backlog-row-error" data-error-code={failure.code}>
          <IconWarn />
          <p className="t-meta">
            <strong className="t-body-strong">{copy.title}</strong>{" "}
            {copy.hint.map((part, i) => (part.code ? <code key={i}>{part.text}</code> : <span key={i}>{part.text}</span>))}
          </p>
        </div>
      ) : null}
    </li>
  );
}
