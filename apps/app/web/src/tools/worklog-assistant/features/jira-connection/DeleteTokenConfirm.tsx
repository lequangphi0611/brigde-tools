import { useId, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import { copy } from "./connection-copy.ts";
import { useDeleteJiraToken } from "./use-jira-connection.ts";
import styles from "./JiraConnectionBlock.module.css";

interface DeleteTokenConfirmProps {
  /** Đóng hộp; `deleted` là true khi đã xoá xong (cha đưa focus về ô token). */
  readonly onClose: (deleted: boolean) => void;
}

/** Hộp xác nhận Xoá token (mẫu `DeleteKeyConfirm` 068): focus ban đầu ở "Huỷ", Escape = Huỷ; liên kết với tài khoản Jira giữ nguyên. */
export function DeleteTokenConfirm({ onClose }: DeleteTokenConfirmProps) {
  const remove = useDeleteJiraToken();
  const [failed, setFailed] = useState(false);
  const headingId = useId();
  const bodyId = useId();

  return (
    <Dialog
      testId="worklog-jira-token-delete-dialog"
      labelledBy={headingId}
      describedBy={bodyId}
      initialFocus={['[data-testid="worklog-jira-token-delete-cancel"]']}
      onDismiss={() => onClose(false)}
    >
      <h2 id={headingId} className={`${styles.heading} t-title-section`}>{copy.deleteDialog.title}</h2>
      <p id={bodyId} className="t-body">{copy.deleteDialog.body}</p>
      {failed ? (
        <p className={`${styles.error} t-meta`} role="alert" data-testid="worklog-jira-token-delete-error">{copy.deleteDialog.error}</p>
      ) : null}
      <div className={styles.actions}>
        <Button
          variant="primary"
          data-testid="worklog-jira-token-delete-confirm"
          disabled={remove.isPending}
          aria-busy={remove.isPending ? "true" : undefined}
          onClick={() => {
            setFailed(false);
            remove.mutate(undefined, { onSuccess: () => onClose(true), onError: () => setFailed(true) });
          }}
        >
          {copy.deleteDialog.confirm}
        </Button>
        <Button variant="secondary" data-testid="worklog-jira-token-delete-cancel" onClick={() => onClose(false)}>{copy.deleteDialog.cancel}</Button>
      </div>
    </Dialog>
  );
}
