import { useId, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import type { FormCopy } from "./connection-logic.ts";
import { useDeleteJiraToken } from "./use-jira-connection.ts";
import styles from "./JiraConnectionBlock.module.css";

interface DeleteTokenConfirmProps {
  /** Đóng hộp; `deleted` là true khi đã xoá xong (cha đưa focus về ô token). */
  readonly onClose: (deleted: boolean) => void;
  /** Copy hộp theo loại Jira (089 Server; 102 Cloud "Xoá email và API token đã lưu?"). */
  readonly texts: FormCopy["deleteDialog"];
}

/** Hộp xác nhận Xoá token (mẫu `DeleteKeyConfirm` 068): focus ban đầu ở "Huỷ", Escape = Huỷ; liên kết với tài khoản Jira giữ nguyên. */
export function DeleteTokenConfirm({ onClose, texts }: DeleteTokenConfirmProps) {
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
      <h2 id={headingId} className={`${styles.heading} t-title-section`}>{texts.title}</h2>
      <p id={bodyId} className="t-body">{texts.body}</p>
      {failed ? (
        <p className={`${styles.error} t-meta`} role="alert" data-testid="worklog-jira-token-delete-error">{texts.error}</p>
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
          {texts.confirm}
        </Button>
        <Button variant="secondary" data-testid="worklog-jira-token-delete-cancel" onClick={() => onClose(false)}>{texts.cancel}</Button>
      </div>
    </Dialog>
  );
}
