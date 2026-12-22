import { useId, useState } from "react";
import { Button } from "../../shared/ui/Button.tsx";
import { Dialog } from "../../shared/ui/Dialog.tsx";
import { aiKeyCopy } from "./account-ai-key-copy.ts";
import { AccountAiKeyCallError } from "./api.ts";
import { useDeleteAccountAiKey } from "./use-account-ai-key.ts";
import styles from "./AccountAiKeyBlock.module.css";

interface AccountAiKeyDeleteConfirmProps {
  /** `deleted`: xoá thành công (cha đưa focus về tiêu đề khối, nút "Xoá key" đã mất); không thì về nút "Xoá key". */
  readonly onClose: (deleted: boolean) => void;
}

/** Hộp xác nhận xoá key AI cá nhân (073, mẫu `DeleteKeyConfirm` của 068): focus ban đầu ở "Huỷ"; key của app không bị ảnh hưởng. 114: thêm câu key chung, `aria-describedby` trỏ cả hai câu. */
export function AccountAiKeyDeleteConfirm({ onClose }: AccountAiKeyDeleteConfirmProps) {
  const d = aiKeyCopy.deleteDialog;
  const remove = useDeleteAccountAiKey();
  const [error, setError] = useState<string | null>(null);
  const headingId = useId();
  const bodyId = useId();
  const sharedId = useId();

  return (
    <Dialog testId="account-ai-key-delete-dialog" labelledBy={headingId} describedBy={`${bodyId} ${sharedId}`} initialFocus={['[data-testid="account-ai-key-delete-cancel"]']} onDismiss={() => onClose(false)}>
      <h2 id={headingId} className={`${styles.heading} t-title-section`}>{d.title}</h2>
      <p id={bodyId} className="t-body">{d.body}</p>
      <p id={sharedId} className="t-body" data-testid="account-ai-key-delete-shared">{d.shared}</p>
      {error !== null ? (
        <p className={`${styles.error} t-meta`} role="alert" data-testid="account-ai-key-delete-error" data-error={error}>{d.failed}</p>
      ) : null}
      <div className={styles.actions}>
        <Button
          variant="primary"
          data-testid="account-ai-key-delete-confirm"
          disabled={remove.isPending}
          aria-busy={remove.isPending ? "true" : undefined}
          onClick={() =>
            remove.mutate(undefined, {
              onSuccess: () => onClose(true),
              onError: (e) => setError(e instanceof AccountAiKeyCallError ? e.code : "network"),
            })
          }
        >
          {d.confirm}
        </Button>
        <Button variant="secondary" data-testid="account-ai-key-delete-cancel" onClick={() => onClose(false)}>{d.cancel}</Button>
      </div>
    </Dialog>
  );
}
