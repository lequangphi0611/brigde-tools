import { useId, useState } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Dialog } from "../../../shared/ui/Dialog.tsx";
import { copy } from "./ai-settings-copy.ts";
import { keyErrorMessage } from "./ai-settings-logic.ts";
import { AiSettingsCallError } from "./api.ts";
import { useDeleteAppKey } from "./use-ai-settings.ts";
import styles from "./AiSettingsBlock.module.css";

interface DeleteKeyConfirmProps {
  readonly onClose: () => void;
}

/** Hộp xác nhận xoá key của app (mẫu `LockConfirm`): focus ban đầu ở "Huỷ"; base URL giữ nguyên; 114: thêm câu về người dùng dựa vào key chung. */
export function DeleteKeyConfirm({ onClose }: DeleteKeyConfirmProps) {
  const remove = useDeleteAppKey();
  const [error, setError] = useState<string | null>(null);
  const headingId = useId();
  const bodyId = useId();
  const sharedId = useId();

  return (
    <Dialog testId="ai-key-delete-dialog" labelledBy={headingId} describedBy={`${bodyId} ${sharedId}`} initialFocus={['[data-testid="ai-key-delete-cancel"]']} onDismiss={onClose}>
      <h2 id={headingId} className={`${styles.heading} t-title-section`}>{copy.deleteDialog.title}</h2>
      <p id={bodyId} className="t-body">{copy.deleteDialog.body}</p>
      <p id={sharedId} className="t-body" data-testid="ai-key-delete-shared">{copy.deleteDialog.shared}</p>
      {error !== null ? (
        <p className={`${styles.error} t-meta`} role="alert" data-testid="ai-key-delete-error" data-error={error}>{keyErrorMessage(error, "set")}</p>
      ) : null}
      <div className={styles.actions}>
        <Button
          variant="primary"
          data-testid="ai-key-delete-confirm"
          disabled={remove.isPending}
          aria-busy={remove.isPending ? "true" : undefined}
          onClick={() =>
            remove.mutate(undefined, {
              onSuccess: onClose,
              onError: (e) => setError(e instanceof AiSettingsCallError ? e.code : "network"),
            })
          }
        >
          {copy.deleteDialog.confirm}
        </Button>
        <Button variant="secondary" data-testid="ai-key-delete-cancel" onClick={onClose}>{copy.deleteDialog.cancel}</Button>
      </div>
    </Dialog>
  );
}
