import { Link } from "@tanstack/react-router";
import { useId } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Dialog } from "../../../shared/ui/Dialog.tsx";
import type { MemberDto } from "./api.ts";
import { copy } from "./member-copy.ts";
import { activeSourceInvite } from "./member-logic.ts";
import { useLock } from "./use-members.ts";
import styles from "./MemberPanels.module.css";

interface LockConfirmProps {
  readonly member: MemberDto;
  readonly onClose: () => void;
  readonly onError: (status: number, code: string) => void;
}

/** Xác nhận khoá tại hàng (mẫu `invite-stop`); nhắc link nguồn còn đang mời. */
export function LockConfirm({ member, onClose, onError }: LockConfirmProps) {
  const lock = useLock();
  const headingId = useId();
  const bodyId = useId();
  const inviteId = activeSourceInvite(member);

  return (
    <Dialog testId="member-lock-group" labelledBy={headingId} describedBy={bodyId} initialFocus={['[data-testid="member-lock-cancel"]']} onDismiss={onClose}>
      <h2 id={headingId} className={`${styles.title} t-title-section`}>{copy.lockTitle(member.username)}</h2>
      <p id={bodyId} className="t-body">{copy.lockBody}</p>
      {inviteId !== null ? (
        <div className={styles.hintBox} data-testid="member-lock-invite-hint">
          <p className="t-body-strong">{copy.inviteHintTitle(inviteId)}</p>
          <p className="t-meta">{copy.inviteHintBody}</p>
          <Link to="/admin/invites" className="t-ui" data-testid="member-lock-invite-link">{copy.inviteHintLink}</Link>
        </div>
      ) : null}
      <div className={styles.actions}>
        <Button
          variant="primary"
          data-testid="member-lock-confirm"
          disabled={lock.isPending}
          aria-busy={lock.isPending ? "true" : undefined}
          onClick={() =>
            lock.mutate(member.id, {
              onSuccess: onClose,
              onError: (e) => {
                const err = e as { status?: number; code?: string };
                onError(err.status ?? 0, err.code ?? "network");
                onClose();
              },
            })
          }
        >
          {copy.lockConfirm}
        </Button>
        <Button variant="secondary" data-testid="member-lock-cancel" onClick={onClose}>{copy.cancel}</Button>
      </div>
    </Dialog>
  );
}
