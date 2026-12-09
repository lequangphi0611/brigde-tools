import { useId } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Dialog } from "../../../shared/ui/Dialog.tsx";
import type { MemberDto } from "./api.ts";
import { copy } from "./member-copy.ts";
import { useResetPassword } from "./use-members.ts";
import styles from "./MemberPanels.module.css";

interface ResetConfirmProps {
  readonly member: MemberDto;
  readonly onClose: () => void;
  /** Mật khẩu tạm nhận được: cha giữ theo id member (không mất khi danh sách tải lại). */
  readonly onTemporaryPassword: (password: string) => void;
  readonly onError: (status: number, code: string) => void;
}

/** Xác nhận đặt lại mật khẩu tại hàng; tài khoản đang khoá được báo "vẫn khoá sau khi đặt lại". */
export function ResetConfirm({ member, onClose, onTemporaryPassword, onError }: ResetConfirmProps) {
  const reset = useResetPassword();
  const headingId = useId();
  const bodyId = useId();

  return (
    <Dialog testId="member-reset-group" labelledBy={headingId} describedBy={bodyId} initialFocus={['[data-testid="member-reset-cancel"]']} onDismiss={() => (reset.isPending ? undefined : onClose())}>
      <h2 id={headingId} className={`${styles.title} t-title-section`}>{copy.resetTitle(member.username)}</h2>
      <p id={bodyId} className="t-body">{copy.resetBody}</p>
      {member.status === "locked" ? <p className={`${styles.muted} t-meta`} data-testid="member-reset-locked-note">{copy.resetLockedNote}</p> : null}
      <div className={styles.actions}>
        <Button
          variant="primary"
          data-testid="member-reset-confirm"
          disabled={reset.isPending}
          aria-busy={reset.isPending ? "true" : undefined}
          onClick={() =>
            reset.mutate(member.id, {
              onSuccess: (r) => {
                onTemporaryPassword(r.temporaryPassword);
                onClose();
              },
              onError: (e) => {
                const err = e as { status?: number; code?: string };
                onError(err.status ?? 0, err.code ?? "network");
                onClose();
              },
            })
          }
        >
          {copy.resetConfirm}
        </Button>
        <Button variant="secondary" data-testid="member-reset-cancel" disabled={reset.isPending} onClick={onClose}>{copy.cancel}</Button>
      </div>
    </Dialog>
  );
}
