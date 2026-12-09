import { useEffect, useId, useRef } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import type { MemberDto } from "./api.ts";
import { copy } from "./member-copy.ts";
import { useResetPassword } from "./use-members.ts";
import styles from "./MemberPanels.module.css";

interface ResetConfirmProps {
  readonly member: MemberDto;
  readonly id: string;
  readonly onClose: () => void;
  /** Mật khẩu tạm nhận được: cha giữ theo id member (không mất khi danh sách tải lại). */
  readonly onTemporaryPassword: (password: string) => void;
  readonly onError: (status: number, code: string) => void;
}

/** Xác nhận đặt lại mật khẩu tại hàng; tài khoản đang khoá được báo "vẫn khoá sau khi đặt lại". */
export function ResetConfirm({ member, id, onClose, onTemporaryPassword, onError }: ResetConfirmProps) {
  const reset = useResetPassword();
  const rootRef = useRef<HTMLDivElement>(null);
  const headingId = useId();
  useEffect(() => rootRef.current?.querySelector<HTMLButtonElement>('[data-testid="member-reset-cancel"]')?.focus(), []);

  return (
    <div
      ref={rootRef}
      className={styles.panel}
      id={id}
      role="group"
      aria-labelledby={headingId}
      data-testid="member-reset-group"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <p id={headingId} className="t-body-strong">{copy.resetTitle(member.username)}</p>
      <p className={`${styles.muted} t-meta`}>{copy.resetBody}</p>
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
        <Button variant="ghost" data-testid="member-reset-cancel" onClick={onClose}>{copy.cancel}</Button>
      </div>
    </div>
  );
}
