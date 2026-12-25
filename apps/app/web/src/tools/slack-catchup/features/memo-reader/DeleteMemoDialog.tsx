import { useEffect, useRef } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import { periodLine } from "../../shared/format.ts";
import { deleteCopy } from "./memo-reader-copy.ts";
import { channelLabel } from "./memo-reader-logic.ts";
import { ignoreRepeatedKey } from "./page-parts.tsx";
import type { DeleteState } from "./use-delete-memo.ts";
import styles from "./MemoReader.module.css";

interface DeleteMemoDialogProps {
  readonly state: DeleteState;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}

export function DeleteMemoDialog({ state, onConfirm, onClose }: DeleteMemoDialogProps) {
  const { memo, pending, error } = state;
  const actions = useRef<HTMLDivElement>(null);

  // Nút mất focus lúc bị khoá khi đang gửi: lỗi thì trả lại.
  useEffect(() => {
    if (error !== null) actions.current?.querySelector<HTMLElement>('[data-testid="catchup-memo-delete-confirm"]')?.focus();
  }, [error]);

  return (
    <Dialog
      testId="catchup-memo-delete-dialog"
      labelledBy="catchup-memo-delete-title"
      initialFocus={['[data-testid="catchup-memo-delete-close"]']}
      dismissible={!pending}
      onDismiss={onClose}
      busy={pending}
    >
      <h2 id="catchup-memo-delete-title" className={`${styles.plainHeading} t-title-section`}>{deleteCopy.title}</h2>
      <div data-testid="catchup-memo-delete-target">
        <p className="t-body-strong">{periodLine(memo.from, memo.to)}</p>
        <ul className={styles.plainList}>
          {memo.channels.map((c) => (
            <li key={`${c.workspaceId}:${c.channelId}`} className={`${styles.wrap} t-meta`}>{channelLabel(c).text}</li>
          ))}
        </ul>
      </div>
      <p className="t-ui">{deleteCopy.body}</p>
      <p className={`${styles.muted} t-meta`}>{deleteCopy.backups}</p>
      {error !== null ? (
        <p role="alert" className={`${styles.failed} t-ui`} data-testid="catchup-memo-delete-error">
          {error === "running" ? deleteCopy.running : deleteCopy.failed}
        </p>
      ) : null}
      <div ref={actions} className={styles.dialogActions} onKeyDown={ignoreRepeatedKey}>
        <Button variant="primary" disabled={pending} onClick={onConfirm} data-testid="catchup-memo-delete-confirm">
          {pending ? deleteCopy.deleting : deleteCopy.confirm}
        </Button>
        <Button disabled={pending} onClick={onClose} data-testid="catchup-memo-delete-close">{deleteCopy.keep}</Button>
      </div>
    </Dialog>
  );
}
