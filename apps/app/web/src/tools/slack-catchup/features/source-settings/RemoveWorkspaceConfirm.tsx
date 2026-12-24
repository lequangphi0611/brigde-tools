import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import type { WorkspaceDto } from "./api.ts";
import { copy } from "./source-settings-copy.ts";
import { afterRemove, removalImpact, type RemovalImpact } from "./source-settings-logic.ts";
import { useReadFreshSettings, useRemoveWorkspace } from "./use-source-settings.ts";
import styles from "./SourceSettings.module.css";

interface RemoveWorkspaceConfirmProps {
  /** Số liệu lúc mở hộp, không đổi theo lần tải nền. */
  readonly workspace: WorkspaceDto;
  /** Hộp mở lại sau 409: nói vì sao nội dung đổi. */
  readonly changed: boolean;
  readonly onCancel: () => void;
  /** Server nói đang được dùng: hỏi lại bằng số liệu mới. */
  readonly onAskAgain: (workspace: WorkspaceDto) => void;
  /** Workspace không còn trong danh sách: vừa xoá, hoặc đã bị xoá ở nơi khác. */
  readonly onDone: (outcome: "removed" | "gone") => void;
}

/** Enter giữ: không kích hoạt nút vừa nhận focus. */
export const blockRepeatEnter = (e: KeyboardEvent): void => {
  if (e.repeat && e.key === "Enter") e.preventDefault();
};

/** Danh sách thứ sẽ mất và thứ còn lại, ở hộp hậu quả. */
function Consequences({ impact }: { readonly impact: Extract<RemovalImpact, { kind: "loss" }> }) {
  const d = copy.removeDialog;
  return (
    <ul className={`${styles.consequences} t-body`}>
      <li data-testid="catchup-workspace-remove-tokens">{impact.people > 0 ? d.tokens(impact.people) : d.noTokens}</li>
      {impact.people > 0 ? <li data-testid="catchup-workspace-remove-slack-tokens">{d.slackTokens}</li> : null}
      <li data-testid="catchup-workspace-remove-memo">{impact.memoRunning ? d.memoRunning : d.noMemo}</li>
      <li data-testid="catchup-workspace-remove-kept">{d.kept}</li>
      <li data-testid="catchup-workspace-remove-readd">{d.readd}</li>
    </ul>
  );
}

/** Hộp xác nhận xoá workspace: focus ban đầu ở "Huỷ", Escape = Huỷ. Có thứ sẽ mất thì nói hậu quả và chỉ khi đó mới gửi `confirmed: true`. */
export function RemoveWorkspaceConfirm({ workspace, changed, onCancel, onAskAgain, onDone }: RemoveWorkspaceConfirmProps) {
  const remove = useRemoveWorkspace();
  const readFresh = useReadFreshSettings();
  const impact = removalImpact(workspace);
  const [error, setError] = useState<"workspace_in_use" | "failed" | null>(null);
  const sending = useRef(false);
  const headingId = useId();
  const bodyId = useId();
  const actions = useRef<HTMLDivElement>(null);
  const d = copy.removeDialog;

  // Nút mất focus lúc bị khoá khi đang gửi: lỗi thì trả lại để bấm lại được bằng bàn phím.
  useEffect(() => {
    if (error !== null && !remove.isPending) actions.current?.querySelector<HTMLElement>('[data-testid="catchup-workspace-remove-confirm"]')?.focus();
  }, [error, remove.isPending]);

  const confirm = (): void => {
    if (sending.current) return;
    sending.current = true;
    setError(null);
    remove.mutate({ id: workspace.id, confirmed: impact.kind === "loss" }, {
      onSuccess: ({ outcome }) => {
        if (outcome === "removed") return onDone(outcome);
        const next = afterRemove(outcome, readFresh(), workspace.id);
        if (next.kind === "gone") onDone("gone");
        else if (next.kind === "ask_again") onAskAgain(next.workspace);
        else setError(next.error);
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
      data-kind={impact.kind === "loss" ? "loss" : "simple"}
    >
      <h2 id={headingId} className={`${styles.heading} t-title-section`}>{d.title(workspace.name)}</h2>
      <div id={bodyId} className={styles.dialogBody}>
        {changed ? <p className={`${styles.warn} t-body`} data-testid="catchup-workspace-remove-changed">{d.changed}</p> : null}
        <p className={`${styles.wrap} t-body`}>{impact.kind === "loss" ? d.lead(workspace.host) : d.body(workspace.host)}</p>
        {impact.kind === "loss" ? <Consequences impact={impact} /> : null}
      </div>
      {error !== null ? (
        <p className={`${styles.error} t-meta`} role="alert" data-testid="catchup-workspace-remove-error" data-error={error}>{d.errors[error]}</p>
      ) : null}
      <div ref={actions} className={styles.actions}>
        <Button
          variant="primary"
          disabled={remove.isPending}
          aria-busy={remove.isPending ? "true" : undefined}
          onClick={confirm}
          onKeyDown={blockRepeatEnter}
          data-testid="catchup-workspace-remove-confirm"
        >
          {remove.isPending ? d.removing : d.confirm}
        </Button>
        <Button variant="secondary" disabled={remove.isPending} onClick={cancel} onKeyDown={blockRepeatEnter} data-testid="catchup-workspace-remove-cancel">{d.cancel}</Button>
      </div>
    </Dialog>
  );
}
