import { Link } from "@tanstack/react-router";
import { useRef, useState } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { More } from "../../../shared/ui/More.tsx";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import { formatDateTime } from "../../../shared/lib/format-time.ts";
import styles from "./Cleanup.module.css";
import type { CleanupIssueDto } from "./cleanup-api.ts";
import { cleanupCopy } from "./cleanup-copy.ts";
import { countText, issueListPage } from "./cleanup-logic.ts";
import { sizeText } from "./data-logic.ts";

const copy = cleanupCopy.list;

/** Toàn bộ issue sẽ dọn, gập sẵn, mỗi lúc chỉ dựng một trang (230). Link mở tab mới để hộp còn nguyên. */
export function CleanupList({ issues }: { readonly issues: readonly CleanupIssueDto[] }) {
  const [page, setPage] = useState(0);
  const shown = issueListPage(issues, page);
  const top = useRef<HTMLDivElement>(null);
  const first = shown.page === 0;
  const last = shown.page === shown.pages - 1;
  const go = (next: number): void => {
    setPage(issueListPage(issues, next).page);
    top.current?.scrollIntoView({ block: "start" });
  };

  return (
    <More summary={copy.summary(countText(issues.length))} testId="cleanup-preview-list">
      <div ref={top} className={`${styles.listTop} ${styles.muted}`}>
        <p className="t-meta">{copy.help}</p>
      </div>
      {shown.pages > 1 ? (
        <div className={`${styles.pager} t-ui`}>
          <Button data-testid="cleanup-preview-prev" aria-disabled={first ? "true" : undefined} onClick={() => (first ? undefined : go(shown.page - 1))}>
            {copy.prev}
          </Button>
          <span className={styles.pageOf}>
            <label>
              {copy.page}{" "}
              <select className={styles.select} data-testid="cleanup-preview-page" value={shown.page} onChange={(e) => go(Number(e.target.value))}>
                {Array.from({ length: shown.pages }, (_, i) => (
                  <option key={i} value={i}>
                    {i + 1}
                  </option>
                ))}
              </select>
            </label>{" "}
            {copy.of(shown.pages)}
          </span>
          <Button data-testid="cleanup-preview-next" aria-disabled={last ? "true" : undefined} onClick={() => (last ? undefined : go(shown.page + 1))}>
            {copy.next}
          </Button>
        </div>
      ) : null}
      <ul className={styles.issues}>
        {shown.items.map((issue) => (
          <li key={issue.id} data-testid="cleanup-preview-issue" data-id={issue.id}>
            <Link to="/issues/$id" params={{ id: issue.id }} target="_blank" rel="noopener" className={`${styles.issueTitle} t-body`} lang={issue.titleTranslation === null ? "ja" : undefined}>
              {issue.titleTranslation ?? issue.title}
            </Link>
            <span className={`${styles.issueMeta} t-meta`}>
              <span>
                {issue.repo}#{issue.number}
              </span>
              {issue.askGitHub ? <StatusBadge tone="neutral">{copy.askGitHub}</StatusBadge> : null}
              <span className={styles.date}>{copy.closed(formatDateTime(issue.closedSince).slice(0, 10))}</span>
              <span className={styles.size}>{copy.size(sizeText(issue.bytes))}</span>
            </span>
          </li>
        ))}
      </ul>
    </More>
  );
}
