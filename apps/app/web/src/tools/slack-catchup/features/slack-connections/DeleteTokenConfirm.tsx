import { useId, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import { copy } from "./slack-connections-copy.ts";
import { useDeleteToken } from "./use-slack-connections.ts";
import styles from "./SlackConnections.module.css";

interface DeleteTokenConfirmProps {
  readonly workspaceId: number;
  readonly name: string;
  readonly host: string;
  readonly tokenHint: string;
  readonly onCancel: () => void;
  readonly onDeleted: () => void;
  /** Workspace không còn trong danh sách (hộp này có thể đã bị gỡ khỏi trang cùng thẻ). */
  readonly onGone: () => void;
}

/** Hộp xác nhận xoá token: focus ban đầu ở "Huỷ", Escape = Huỷ; đang gửi thì không đóng. */
export function DeleteTokenConfirm({ workspaceId, name, host, tokenHint, onCancel, onDeleted, onGone }: DeleteTokenConfirmProps) {
  const remove = useDeleteToken(workspaceId);
  const [failed, setFailed] = useState(false);
  const sending = useRef(false);
  const headingId = useId();
  const bodyId = useId();
  const d = copy.dialog;

  const confirm = async (): Promise<void> => {
    if (sending.current) return;
    sending.current = true;
    setFailed(false);
    const outcome = await remove.mutateAsync();
    sending.current = false;
    if (outcome.ok) onDeleted();
    else if (outcome.code === "workspace_not_found") onGone();
    else setFailed(true);
  };

  const cancel = (): void => {
    if (!sending.current) onCancel();
  };

  return (
    <Dialog
      testId="catchup-connection-delete-dialog"
      labelledBy={headingId}
      describedBy={bodyId}
      initialFocus={['[data-testid="catchup-connection-delete-cancel"]']}
      dismissible={!remove.isPending}
      onDismiss={cancel}
    >
      <h2 id={headingId} className={`${styles.heading} ${styles.wrap} t-title-section`}>{d.title(name)}</h2>
      <p id={bodyId} className={`${styles.wrap} t-body`}>{d.body(host, tokenHint)}</p>
      <p className={`${styles.wrap} t-body`}>{d.leaked}</p>
      {failed ? (
        <p className={`${styles.error} t-meta`} role="alert" data-testid="catchup-connection-delete-error" data-error="failed">{d.failed}</p>
      ) : null}
      <div className={styles.actions}>
        <Button
          variant="primary"
          disabled={remove.isPending}
          aria-busy={remove.isPending ? "true" : undefined}
          onClick={() => void confirm()}
          data-testid="catchup-connection-delete-confirm"
        >
          {remove.isPending ? d.removing : d.confirm}
        </Button>
        <Button variant="secondary" disabled={remove.isPending} onClick={cancel} data-testid="catchup-connection-delete-cancel">{d.cancel}</Button>
      </div>
    </Dialog>
  );
}
