import { useEffect } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconExternal } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { ResultLine } from "../../../../shared/ui/ResultLine.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { CLEANED_COPY as copy, cleanedTitle, reloadedText } from "./cleaned.ts";
import styles from "./CleanedNote.module.css";
import { useReload } from "./use-reload.ts";

interface CleanedNoteProps {
  readonly issueId: string;
  /** `issue.contentsCleanedAt`; `null` khi nội dung còn đủ. */
  readonly cleanedAt: string | null;
  readonly closed: boolean;
  readonly url: string | null;
  readonly translateCount: number;
}

/**
 * Hộp của issue đã dọn + "Tải lại", và câu kết quả sau đó (230). Nơi dùng luôn vẽ ở cùng một chỗ với `key` theo issue, để kết quả còn
 * lại khi `cleanedAt` về `null`.
 */
export function CleanedNote({ issueId, cleanedAt, closed, url, translateCount }: CleanedNoteProps) {
  const reload = useReload(issueId);
  const unavailable = reload.unavailable && !reload.pending;
  const done = reload.done && cleanedAt === null;
  // Hộp và nút "Tải lại" vừa biến mất: focus về tiêu đề issue.
  useEffect(() => {
    if (done) document.getElementById("issue-panel-title")?.focus();
  }, [done]);

  if (done)
    return (
      <div className={styles.done}>
        <ResultLine testId="issue-reload-done">{reloadedText(closed, translateCount)}</ResultLine>
      </div>
    );
  if (cleanedAt === null) return null;
  return (
    <Notice
      role="note"
      testId="issue-cleaned"
      actions={
        <>
          <Button variant={reload.unavailable ? "secondary" : "primary"} data-testid="issue-reload" aria-disabled={reload.pending ? "true" : undefined} aria-busy={reload.pending ? "true" : undefined} onClick={reload.send}>
            {reload.pending ? copy.reloading : copy.reload}
          </Button>
          {reload.unavailable && url !== null ? (
            <a className={`${styles.link} t-ui`} href={url} target="_blank" rel="noopener noreferrer" data-testid="issue-cleaned-github-link">
              {copy.github}
              <IconExternal />
            </a>
          ) : null}
        </>
      }
    >
      {closed || !unavailable ? (
        <p className={styles.title}>
          {closed ? <StatusBadge tone="neutral">{copy.closed}</StatusBadge> : null}
          {unavailable ? null : <span className="t-body-strong">{cleanedTitle(cleanedAt)}</span>}
        </p>
      ) : null}
      {unavailable ? (
        <div role="alert" data-testid="issue-reload-unavailable">
          <p className="t-body-strong">{copy.unavailableTitle}</p>
          <p>{copy.unavailableBody}</p>
        </div>
      ) : (
        <p>{copy.body}</p>
      )}
      {reload.failed && !reload.pending ? (
        <p className={styles.error} role="alert" data-testid="issue-reload-error">
          {copy.error}
        </p>
      ) : null}
    </Notice>
  );
}
