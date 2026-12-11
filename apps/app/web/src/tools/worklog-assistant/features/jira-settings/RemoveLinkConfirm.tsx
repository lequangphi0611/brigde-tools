import { useId, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import type { JiraLinkRow } from "./api.ts";
import { copy } from "./jira-settings-copy.ts";
import { removeDialogText, removeErrorView } from "./jira-settings-logic.ts";
import { useRemoveJiraLink } from "./use-jira-settings.ts";
import styles from "./JiraSettings.module.css";

interface RemoveLinkConfirmProps {
  readonly row: JiraLinkRow;
  /** Đóng hộp; `removed` là true khi đã gỡ xong (cha đưa focus về tiêu đề khối). */
  readonly onClose: (removed: boolean) => void;
}

/** Hộp xác nhận Gỡ liên kết (089 UI-2, mẫu Xoá token): focus ban đầu ở "Huỷ", Escape = Huỷ; gỡ liên kết xoá luôn token đã lưu của người đó. */
export function RemoveLinkConfirm({ row, onClose }: RemoveLinkConfirmProps) {
  const remove = useRemoveJiraLink();
  const [error, setError] = useState<ReturnType<typeof removeErrorView>>(null);
  const headingId = useId();
  const bodyId = useId();
  const text = removeDialogText(row);
  const d = copy.links.removeDialog;

  return (
    <Dialog
      testId="worklog-jira-link-remove-dialog"
      labelledBy={headingId}
      describedBy={bodyId}
      initialFocus={['[data-testid="worklog-jira-link-remove-cancel"]']}
      onDismiss={() => onClose(false)}
    >
      <h2 id={headingId} className={`${styles.heading} t-title-section`}>{text.title}</h2>
      <p id={bodyId} className="t-body">{text.body}</p>
      {error !== null ? (
        <p className={`${styles.error} t-meta`} role="alert" data-testid="worklog-jira-link-remove-error" data-error={error.error}>{error.message}</p>
      ) : null}
      <div className={styles.actions}>
        <Button
          variant="primary"
          data-testid="worklog-jira-link-remove-confirm"
          disabled={remove.isPending}
          aria-busy={remove.isPending ? "true" : undefined}
          onClick={() => {
            setError(null);
            remove.mutate(row.userId, {
              onSuccess: (outcome) => {
                const e = removeErrorView(outcome);
                if (e === null) onClose(true);
                else setError(e);
              },
            });
          }}
        >
          {d.confirm}
        </Button>
        <Button variant="secondary" data-testid="worklog-jira-link-remove-cancel" onClick={() => onClose(false)}>{d.cancel}</Button>
      </div>
    </Dialog>
  );
}
