import { Link } from "@tanstack/react-router";
import { useEffect, useId, useRef } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import type { MemberDto } from "./api.ts";
import { copy } from "./member-copy.ts";
import { activeSourceInvite } from "./member-logic.ts";
import { useLock } from "./use-members.ts";
import styles from "./MemberPanels.module.css";

interface LockConfirmProps {
  readonly member: MemberDto;
  readonly id: string;
  readonly onClose: () => void;
  readonly onError: (status: number, code: string) => void;
}

/** Xác nhận khoá tại hàng (mẫu `invite-stop`); nhắc link nguồn còn đang mời. */
export function LockConfirm({ member, id, onClose, onError }: LockConfirmProps) {
  const lock = useLock();
  const rootRef = useRef<HTMLDivElement>(null);
  const headingId = useId();
  const inviteId = activeSourceInvite(member);
  useEffect(() => rootRef.current?.querySelector<HTMLButtonElement>('[data-testid="member-lock-cancel"]')?.focus(), []);

  return (
    <div
      className={styles.panel}
      ref={rootRef}
      id={id}
      role="group"
      aria-labelledby={headingId}
      data-testid="member-lock-group"
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <p id={headingId} className="t-body-strong">{copy.lockTitle(member.username)}</p>
      <p className={`${styles.muted} t-meta`}>{copy.lockBody}</p>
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
        <Button variant="ghost" data-testid="member-lock-cancel" onClick={onClose}>{copy.cancel}</Button>
      </div>
    </div>
  );
}
