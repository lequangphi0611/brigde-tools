import { useId } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Dialog } from "../../../shared/ui/Dialog.tsx";
import type { MemberDto } from "./api.ts";
import { copy } from "./member-copy.ts";
import { useChangeRole } from "./use-members.ts";
import styles from "./MemberPanels.module.css";

interface RoleConfirmProps {
  readonly member: MemberDto;
  /** Hướng đổi: nâng member lên admin hoặc hạ admin xuống member. */
  readonly direction: "promote" | "demote";
  /** Đóng hộp; `done` là true khi đã đổi xong (cha đọc để báo sr-only). */
  readonly onClose: (done: boolean) => void;
  readonly onError: (status: number, code: string) => void;
}

/** Xác nhận nâng/hạ vai trò tại hàng (mẫu `LockConfirm`); focus mặc định ở Huỷ. */
export function RoleConfirm({ member, direction, onClose, onError }: RoleConfirmProps) {
  const change = useChangeRole();
  const headingId = useId();
  const bodyId = useId();
  const promote = direction === "promote";
  const u = member.username;
  const id = `member-${direction}`;

  return (
    <Dialog testId={`${id}-group`} labelledBy={headingId} describedBy={bodyId} initialFocus={[`[data-testid="${id}-cancel"]`]} onDismiss={() => onClose(false)}>
      <h2 id={headingId} className={`${styles.title} t-title-section`}>{promote ? copy.promoteTitle(u) : copy.demoteTitle(u)}</h2>
      <p id={bodyId} className="t-body">{promote ? copy.promoteBody(u) : copy.demoteBody(u)}</p>
      {promote && member.status === "locked" ? <p className="t-meta" data-testid="member-promote-locked-note">{copy.promoteLockedNote(u)}</p> : null}
      <div className={styles.actions}>
        <Button
          variant="primary"
          data-testid={`${id}-confirm`}
          disabled={change.isPending}
          aria-busy={change.isPending ? "true" : undefined}
          onClick={() =>
            change.mutate(
              { id: member.id, role: promote ? "admin" : "member" },
              {
                onSuccess: () => onClose(true),
                onError: (e) => {
                  const err = e as { status?: number; code?: string };
                  onError(err.status ?? 0, err.code ?? "network");
                  onClose(false);
                },
              },
            )
          }
        >
          {promote ? copy.promote : copy.demote}
        </Button>
        <Button variant="secondary" data-testid={`${id}-cancel`} onClick={() => onClose(false)}>{copy.cancel}</Button>
      </div>
    </Dialog>
  );
}
