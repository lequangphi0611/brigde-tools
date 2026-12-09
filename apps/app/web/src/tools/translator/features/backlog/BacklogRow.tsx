import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { formatTime } from "../../../../shared/lib/format-time.ts";
import { useIsAdmin } from "../../../../shared/api/viewer-role.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconWarn } from "../../../../shared/ui/Icons.tsx";
import { JaTag } from "../../../../shared/ui/JaTag.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { hostOfUrl } from "../../shared/github-hint.ts";
import { issuePanelNav } from "../issue-reader/index.ts";
import type { BacklogRowDto } from "./api.ts";
import { loadErrorCopy, rowRef, rowTags, rowTitle, type LoadErrorCode } from "./backlog-labels.ts";
import styles from "./BacklogRow.module.css";

interface BacklogRowProps {
  readonly row: BacklogRowDto;
  readonly now: Date;
  /** Search hiện tại của `/backlog` (giữ bộ lọc khi mở panel). */
  readonly search: object;
  /** Dòng đang mở trong panel (027). */
  readonly panelCurrent: boolean;
  /** Dòng này đang tải nội dung. */
  readonly pending: boolean;
  /** Có dòng nào đang tải (các nút khác bị khoá). */
  readonly busy: boolean;
  readonly failure: { readonly code: LoadErrorCode; readonly reason?: string } | null;
  readonly onLoad: (issueId: string) => void;
}

/** Một dòng backlog (023): ref + title (link khi đã tải nội dung), nhãn, thời điểm cập nhật, nút "Tải nội dung" khi chỉ có mốc. */
export function BacklogRow({ row, now, search, panelCurrent, pending, busy, failure, onLoad }: BacklogRowProps) {
  const isAdmin = useIsAdmin();
  const titleId = useId();
  const rawTitle = rowTitle(row);
  // Member không có nút "Tải nội dung" (031): dòng chỉ có mốc vẫn mở được panel để thấy "chưa tải nội dung".
  const title = rawTitle.kind === "plain" && !isAdmin ? ({ kind: "link", vi: null, ja: rawTitle.ja } as const) : rawTitle;
  const ref = rowRef(row);
  const copy = failure ? loadErrorCopy(failure.code, failure.reason, hostOfUrl(row.url ?? "")) : null;
  const fullTitle = title.kind === "no-card" ? undefined : title.kind === "link" && title.vi !== null ? `${title.vi}\n${title.ja}` : title.ja;

  return (
    <li className={styles.row} data-testid="backlog-row" data-issue-id={row.id} data-loaded={String(row.contentsLoaded)} data-closed={String(row.closedOnBoard)} data-listening={String(row.listening)} {...(panelCurrent ? { "data-panel-current": "true" } : {})}>
      <div className={styles.title} id={titleId}>
        {title.kind === "no-card" ? (
          <span className={`${styles.muted} t-body`} data-testid="backlog-row-no-card">
            Chưa có thông tin, chờ lần quét sau
          </span>
        ) : title.kind === "link" ? (
          <Link {...issuePanelNav("/backlog", search, row.id)} className={styles.titleLink} data-testid="backlog-row-title" {...(fullTitle !== undefined ? { title: fullTitle } : {})}>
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
          </Link>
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
        {rowTags(row).map((t) => (
          <StatusBadge key={t.tag} tone="neutral" data-testid="backlog-row-tag" data-tag={t.tag}>
            {t.label}
          </StatusBadge>
        ))}
        {ref !== null ? <span data-testid="backlog-row-ref">{ref}</span> : null}
        {ref !== null ? <span aria-hidden="true">·</span> : null}
        <time dateTime={row.updatedAt}>{formatTime(row.updatedAt, now)}</time>
      </div>
      <div className={styles.action}>
        {!row.contentsLoaded && isAdmin ? (
          <Button variant="secondary" data-testid="backlog-load" aria-describedby={titleId} disabled={busy} {...(pending ? { "aria-busy": "true" as const } : {})} onClick={() => onLoad(row.id)}>
            {pending ? "Đang tải…" : "Tải nội dung"}
          </Button>
        ) : null}
      </div>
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
