import { useEffect, useId, useRef } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import { memoCopy } from "./memo-run-copy.ts";
import styles from "./MemoRun.module.css";

interface CancelDialogProps {
  readonly pending: boolean;
  readonly failed: boolean;
  readonly onConfirm: () => void;
  readonly onClose: () => void;
}

/** Hỏi lại trước khi huỷ (D-17). Đang gửi thì không đóng được. */
export function CancelDialog({ pending, failed, onConfirm, onClose }: CancelDialogProps) {
  const id = useId();
  const actionsRef = useRef<HTMLDivElement>(null);
  // Huỷ lỗi: nút vừa khoá đã làm mất focus, trả về lựa chọn an toàn.
  useEffect(() => {
    if (failed) actionsRef.current?.querySelector<HTMLElement>('[data-testid="catchup-cancel-close"]')?.focus();
  }, [failed]);
  return (
    <Dialog
      testId="catchup-cancel-dialog"
      busy={pending}
      dismissible={!pending}
      labelledBy={`${id}-title`}
      describedBy={`${id}-body`}
      initialFocus={['[data-testid="catchup-cancel-close"]']}
      onDismiss={onClose}
    >
      <h2 id={`${id}-title`} className={`${styles.heading} t-title-section`}>{memoCopy.cancelTitle}</h2>
      <p id={`${id}-body`} className="t-ui">{memoCopy.cancelBody}</p>
      {failed ? <p role="alert" className={`${styles.errorText} t-meta`} data-testid="catchup-cancel-error">{memoCopy.cancelError}</p> : null}
      <div ref={actionsRef} className={styles.actions}>
        <Button variant="primary" disabled={pending} onClick={onConfirm} data-testid="catchup-cancel-confirm">
          {pending ? memoCopy.cancelling : memoCopy.cancelConfirm}
        </Button>
        <Button disabled={pending} onClick={onClose} data-testid="catchup-cancel-close">{memoCopy.cancelKeep}</Button>
      </div>
    </Dialog>
  );
}
