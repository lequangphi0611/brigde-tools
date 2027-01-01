import { useEffect, useId, useRef } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import type { ScanState } from "../../shared/board-scan.ts";
import type { CopyRole } from "../../shared/github-hint.ts";
import { removalCopy } from "./project-removal-copy.ts";
import { refreshOnClose, removeDialogView, type ProjectRemoved } from "./project-removal-logic.ts";
import { useProjectRemoval } from "./use-project-removal.ts";
import styles from "./ProjectRemoveDialog.module.css";

interface ProjectRemoveDialogProps {
  readonly seq: number;
  /** Tên board như nơi mở hiện (`projectName`: title, rỗng thì `owner/number`). */
  readonly name: string;
  readonly role: CopyRole;
  /** Tên member có quyền xem, khi nơi mở biết (228). */
  readonly memberNames?: readonly string[];
  /** Trạng thái quét của board, khi nơi mở biết (018): đang tạm dừng thì không gợi ý Tạm dừng quét. */
  readonly scanState?: ScanState | undefined;
  /** Đóng không gỡ (Huỷ/Đóng/Escape). `refresh`: board đã không còn (xem trước 404 hoặc gỡ trả `project_not_found`), nơi mở nên làm mới. */
  readonly onClose: (refresh: boolean) => void;
  /**
   * Gỡ thành công; nơi mở đóng hộp và tự xử lý tiếp (admin: câu đã gỡ + focus; member: về `/`). Trả promise thì hook đợi nó xong rồi
   * mới làm mới query của translator (member điều hướng trước).
   */
  readonly onRemoved: (removed: ProjectRemoved) => void | Promise<unknown>;
}

/**
 * Hộp xác nhận gỡ board (120a UI-3), chung admin (`/admin/projects`) và member (đầu Backlog). Mỗi lần mở đọc mới xem trước; chỉ có
 * nút gỡ khi đã thấy số liệu; focus đầu ở nút Huỷ; cha trả focus khi đóng. Đang gỡ thì không đóng được.
 */
export function ProjectRemoveDialog({ seq, name, role, memberNames, scanState, onClose, onRemoved }: ProjectRemoveDialogProps) {
  const removal = useProjectRemoval(seq, onRemoved);
  const headingId = useId();
  const bodyId = useId();
  const view = removeDialogView({ name, role, preview: removal.preview, removeError: removal.removeError, memberNames, scanState });
  const actions = useRef<HTMLDivElement>(null);
  // Nút gỡ khoá lúc đang gửi nên mất focus: gỡ lỗi thì trả focus về nút còn bấm được đầu tiên (xác nhận, hoặc "Đóng").
  const failed = removal.removeError !== null && !removal.removing;
  useEffect(() => {
    if (failed) actions.current?.querySelector<HTMLButtonElement>("button")?.focus();
  }, [failed]);
  const close = (): void => {
    if (!removal.removing) onClose(refreshOnClose(removal.preview, removal.removeError));
  };

  return (
    <Dialog
      testId="project-remove-confirm"
      labelledBy={headingId}
      describedBy={bodyId}
      initialFocus={['[data-testid="project-remove-cancel"]']}
      dismissible={!removal.removing}
      onDismiss={close}
      wide
      busy={removal.removing}
      data-seq={String(seq)}
      data-state={view.state}
      {...(view.reason !== null ? { "data-reason": view.reason } : {})}
    >
      <h2 id={headingId} className={`${styles.title} t-title-section`}>{view.title}</h2>
      {view.state === "loading" ? (
        <p id={bodyId} className={`${styles.muted} t-meta`} role="status" aria-busy="true" data-testid="project-remove-loading">{removalCopy.loading}</p>
      ) : null}
      {view.state === "error" ? (
        <Notice
          variant="error"
          role="alert"
          flush
          id={bodyId}
          testId="project-remove-load-error"
          title={removalCopy.loadErrorTitle}
          actions={<Button data-testid="project-remove-retry" onClick={removal.retry}>{removalCopy.retry}</Button>}
        >
          <p>{removalCopy.loadErrorBody}</p>
        </Notice>
      ) : null}
      {view.body !== null ? <p id={bodyId} className="t-body">{view.body}</p> : null}
      {view.purge !== null && view.keep !== null ? (
        <ul className={`${styles.items} t-body`}>
          <li data-testid="project-remove-purge" data-count={String(view.purge.count)}>{view.purge.text}</li>
          <li data-testid="project-remove-keep" data-count={String(view.keep.count)}>{view.keep.text}</li>
          {view.members !== null ? (
            <li data-testid="project-remove-members" data-count={String(view.members.count)}>{view.members.text}</li>
          ) : null}
        </ul>
      ) : null}
      {view.irreversible ? (
        <Notice variant="warning" role="note" flush testId="project-remove-irreversible" title={removalCopy.irreversibleTitle}>
          <p>{removalCopy.irreversibleBody}</p>
          {view.pauseHint !== null ? <p>{view.pauseHint}</p> : null}
        </Notice>
      ) : null}
      {view.error !== null ? (
        <p className={`${styles.error} t-meta`} role="alert" data-testid="project-remove-error" data-error-code={view.error.code}>{view.error.text}</p>
      ) : null}
      <div ref={actions} className={styles.actions}>
        {view.canSubmit ? (
          <Button
            variant="danger"
            data-testid="project-remove-submit"
            disabled={removal.removing}
            aria-busy={removal.removing ? "true" : undefined}
            onClick={removal.remove}
          >
            {removal.removing ? removalCopy.submitting : removalCopy.submit}
          </Button>
        ) : null}
        <Button variant="secondary" data-testid="project-remove-cancel" disabled={removal.removing} onClick={close}>{view.cancelLabel}</Button>
      </div>
    </Dialog>
  );
}
