import { useId, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import type { WorkspaceDto } from "./api.ts";
import { copy } from "./source-settings-copy.ts";
import { useRemoveWorkspace } from "./use-source-settings.ts";
import styles from "./SourceSettings.module.css";

interface RemoveWorkspaceConfirmProps {
  readonly workspace: WorkspaceDto;
  readonly onCancel: () => void;
  /** Workspace không còn trong danh sách: vừa xoá, hoặc đã bị xoá ở nơi khác. */
  readonly onDone: (outcome: "removed" | "workspace_not_found") => void;
}

/** Hộp xác nhận xoá workspace: focus ban đầu ở "Huỷ", Escape = Huỷ. Workspace đang được dùng thì chỉ báo lỗi (178f làm trọn luồng gỡ). */
export function RemoveWorkspaceConfirm({ workspace, onCancel, onDone }: RemoveWorkspaceConfirmProps) {
  const remove = useRemoveWorkspace();
  const [error, setError] = useState<"workspace_in_use" | "failed" | null>(null);
  const sending = useRef(false);
  const headingId = useId();
  const bodyId = useId();
  const d = copy.removeDialog;

  const confirm = (): void => {
    if (sending.current) return;
    sending.current = true;
    setError(null);
    remove.mutate(workspace.id, {
      onSuccess: ({ outcome }) => {
        if (outcome === "removed" || outcome === "workspace_not_found") onDone(outcome);
        else setError(outcome);
      },
      onSettled: () => {
        sending.current = false;
      },
    });
  };

  // Đang gửi thì không huỷ được (nút lẫn Escape): kết quả xoá còn phải báo.
  const cancel = (): void => {
    if (!sending.current) onCancel();
  };

  return (
    <Dialog
      testId="catchup-workspace-remove-dialog"
      labelledBy={headingId}
      describedBy={bodyId}
      initialFocus={['[data-testid="catchup-workspace-remove-cancel"]']}
      dismissible={!remove.isPending}
      onDismiss={cancel}
    >
      <h2 id={headingId} className={`${styles.heading} t-title-section`}>{d.title(workspace.name)}</h2>
      <p id={bodyId} className={`${styles.wrap} t-body`}>{d.body(workspace.host)}</p>
      {error !== null ? (
        <p className={`${styles.error} t-meta`} role="alert" data-testid="catchup-workspace-remove-error" data-error={error}>{d.errors[error]}</p>
      ) : null}
      <div className={styles.actions}>
        <Button
          variant="primary"
          disabled={remove.isPending}
          aria-busy={remove.isPending ? "true" : undefined}
          onClick={confirm}
          data-testid="catchup-workspace-remove-confirm"
        >
          {remove.isPending ? d.removing : d.confirm}
        </Button>
        <Button variant="secondary" disabled={remove.isPending} onClick={cancel} data-testid="catchup-workspace-remove-cancel">{d.cancel}</Button>
      </div>
    </Dialog>
  );
}
