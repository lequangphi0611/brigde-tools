import { useId, useRef } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import { channelTitle, periodLine } from "../../shared/format.ts";
import { confirmCopy } from "./memo-run-copy.ts";
import type { Draft } from "./memo-run-logic.ts";
import styles from "./MemoRun.module.css";

interface ConfirmDialogProps {
  readonly draft: Draft;
  readonly pending: boolean;
  readonly onSubmit: () => void;
  readonly onClose: () => void;
}

/** Nói rõ sẽ gửi gì cho ai trước khi gửi (AC-16). Hiện ở mọi lần tạo, kể cả chạy lại. */
export function ConfirmDialog({ draft, pending, onSubmit, onClose }: ConfirmDialogProps) {
  const id = useId();
  const titleId = `${id}-title`;
  const leadId = `${id}-lead`;
  const statusRef = useRef<HTMLDivElement>(null);
  const lead = confirmCopy.lead(draft.channels.length);
  return (
    <Dialog
      testId="catchup-confirm"
      data-mode={draft.mode}
      wide
      busy={pending}
      labelledBy={titleId}
      describedBy={leadId}
      initialFocus={['[data-testid="catchup-confirm-close"]']}
      onDismiss={onClose}
    >
      <h2 id={titleId} className={`${styles.heading} t-title-section`}>{confirmCopy.title[draft.mode]}</h2>
      <p id={leadId} className="t-ui">
        {lead.before}
        <strong>{lead.strong}</strong>
        {lead.after}
      </p>
      {draft.mode === "rerun" ? <p className="t-ui" data-testid="catchup-confirm-rerun">{confirmCopy.rerunNote}</p> : null}
      {draft.replaces ? <p className="t-ui" data-testid="catchup-confirm-replaces">{confirmCopy.replaces}</p> : null}
      {draft.removed.length > 0 ? <p className={`${styles.warnText} ${styles.wrap} t-ui`} data-testid="catchup-confirm-removed">{confirmCopy.removed(draft.removed)}</p> : null}
      <div className={styles.summaryBlock}>
        <div data-testid="catchup-confirm-channels">
          <p className="t-label">{confirmCopy.channels}</p>
          <ul className={styles.plainList}>
            {draft.channels.map((c) => (
              <li key={`${c.workspaceId}:${c.channelId}`} className={styles.head} data-testid="catchup-confirm-channel">
                <span className={`${styles.wrap} t-ui`}>{`${channelTitle(c)} · ${c.workspaceName}`}</span>
                {c.isPrivate ? <span className={`${styles.tag} t-meta`}>{confirmCopy.private}</span> : null}
              </li>
            ))}
          </ul>
        </div>
        <div data-testid="catchup-confirm-range">
          <p className="t-label">{confirmCopy.range}</p>
          <p className="t-ui">{periodLine(draft.from, draft.to)}</p>
        </div>
        {draft.callNames.length > 0 ? (
          <div data-testid="catchup-confirm-call-names">
            <p className="t-label">{confirmCopy.callNames}</p>
            <p className={`${styles.wrap} t-ui`}>{draft.callNames.join(", ")}</p>
          </div>
        ) : null}
      </div>
      <div data-testid="catchup-confirm-content">
        <p className="t-label">{confirmCopy.contentTitle}</p>
        <ul className={`${styles.bullets} t-meta`}>
          {[...confirmCopy.content, draft.callNames.length > 0 ? confirmCopy.meWithNames : confirmCopy.meNoNames].map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </div>
      <p className="t-meta" data-testid="catchup-confirm-notes">{confirmCopy.notes}</p>
      <div className={styles.dialogActions}>
        <div ref={statusRef} role="status" tabIndex={-1}>{pending ? <p className="t-meta" data-testid="catchup-confirm-pending">{confirmCopy.pending}</p> : null}</div>
        <div className={styles.actions}>
          <Button
            variant="primary"
            disabled={pending}
            onClick={() => {
              // Nút sắp khoá: giữ focus trong hộp, ở chỗ không bấm được, để Enter giữ hay bấm đúp không đóng hộp và cắt request.
              statusRef.current?.focus();
              onSubmit();
            }}
            data-testid="catchup-confirm-submit"
          >
            {pending ? confirmCopy.checking : confirmCopy.submit[draft.mode]}
          </Button>
          <Button onClick={onClose} data-testid="catchup-confirm-close">{confirmCopy.back}</Button>
        </div>
      </div>
    </Dialog>
  );
}
