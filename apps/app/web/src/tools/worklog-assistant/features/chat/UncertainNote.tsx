import { useId } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconExternal } from "../../../../shared/ui/Icons.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { copy } from "./chat-copy.ts";
import styles from "./DraftEntry.module.css";

export interface UncertainNoteProps {
  /** Ticket đã gửi và link của nó; `null` = dòng không còn ticket hay không có địa chỉ. */
  readonly jira: { readonly ticket: string; readonly href: string } | null;
  readonly busy: boolean;
  /** Câu lỗi của lần "Chưa có" vừa rồi. */
  readonly error: string | null;
  readonly onLogged: () => void;
  readonly onNotLogged: () => void;
}

/** 206 AC-9: dòng chưa rõ đã lên Jira chưa; người dùng kiểm rồi chọn một trong hai. */
export function UncertainNote({ jira, busy, error, onLogged, onNotLogged }: UncertainNoteProps) {
  const newTabId = useId();
  const t = copy.board.uncertain;
  return (
    <div className={`${styles.check} t-meta`} data-testid="worklog-board-entry-uncertain">
      <p>
        <StatusBadge tone="warning">{t.title}</StatusBadge>
      </p>
      <p>
        {t.why}{" "}
        {jira === null ? (
          t.noTicket
        ) : (
          <>
            <a className={styles.jira} href={jira.href} target="_blank" rel="noopener noreferrer" aria-describedby={newTabId} data-testid="worklog-board-entry-uncertain-jira">
              {t.jira(jira.ticket)}
              <IconExternal />
            </a>
            {t.thenChoose}
          </>
        )}
      </p>
      <span id={newTabId} className="sr-only">
        {copy.logBatch.newTab}
      </span>
      <div className={styles.choices}>
        <Button variant="secondary" data-testid="worklog-board-entry-uncertain-logged" disabled={busy} onClick={onLogged}>
          {t.logged}
        </Button>
        <Button variant="secondary" data-testid="worklog-board-entry-uncertain-not-logged" disabled={busy} aria-busy={busy} onClick={onNotLogged}>
          {t.notLogged}
        </Button>
      </div>
      {error !== null ? (
        <p className={styles.failed} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}
