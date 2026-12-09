import { Link } from "@tanstack/react-router";
import { useId, useState } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { IconLock } from "../../../shared/ui/Icons.tsx";
import { tools as registry } from "../../tool-registry.ts";
import { toolDisplayName } from "../invites/invite-logic.ts";
import type { MemberDto } from "./api.ts";
import { AccessEditor } from "./AccessEditor.tsx";
import { LockConfirm } from "./LockConfirm.tsx";
import { copy } from "./member-copy.ts";
import { accessLines, lastLoginLabel, lockedAtLabel, memberStatusLabel, roleLabel, rowActions, rowErrorText, sessionsLabel, sourceLabel } from "./member-logic.ts";
import { ResetConfirm } from "./ResetConfirm.tsx";
import { TempPasswordResult } from "./TempPasswordResult.tsx";
import { UsernameEditor } from "./UsernameEditor.tsx";
import { useUnlock } from "./use-members.ts";
import styles from "./MemberRow.module.css";

type Panel = "access" | "lock" | "reset" | "username";

interface MemberRowProps {
  readonly member: MemberDto;
  /** Mật khẩu tạm đang hiện của member này (state do trang giữ theo id). */
  readonly temporaryPassword: string | undefined;
  readonly onTemporaryPassword: (id: number, password: string) => void;
  readonly onTemporaryPasswordDone: (id: number) => void;
}

const statusClass = { active: styles.ok, password_change_required: styles.warning, locked: styles.locked } as const;

/** Một tài khoản: thông tin, nút thao tác và (tối đa) một vùng thao tác đang mở. */
export function MemberRow({ member, temporaryPassword, onTemporaryPassword, onTemporaryPasswordDone }: MemberRowProps) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const unlock = useUnlock();
  const usernameId = `member-username-${member.id}`;
  const panelId = useId();
  const actions = rowActions(member);
  const locked = temporaryPassword !== undefined;
  const lines = accessLines(member.access, (id) => toolDisplayName(registry, id));

  const toggle = (next: Panel): void => {
    setRowError(null);
    setPanel((cur) => (cur === next ? null : next));
  };
  const close = (): void => setPanel(null);
  const fail = (status: number, code: string): void => setRowError(rowErrorText(status, code));
  const button = (testId: string, label: string, next: Panel) => (
    <Button
      variant="ghost"
      data-testid={testId}
      aria-describedby={usernameId}
      aria-expanded={panel === next}
      aria-controls={panel === next ? panelId : undefined}
      disabled={locked}
      onClick={() => toggle(next)}
    >
      {label}
    </Button>
  );

  return (
    <li className={styles.row} data-testid="member-row" data-member-id={String(member.id)} data-role={member.role} data-status={member.status}>
      <div className={styles.status}>
        <span className={`${styles.badge} ${statusClass[member.status]} t-label`} data-testid="member-status">
          {member.status === "locked" ? <IconLock size={12} /> : null}
          {memberStatusLabel(member.status)}
        </span>
      </div>
      <div className={styles.main}>
        <p className={styles.head}>
          <span id={usernameId} className="t-body-strong" data-testid="member-username">{member.username}</span>
          {member.isSelf ? <span className={`${styles.chip} t-label`} data-testid="member-self">{copy.you}</span> : null}
          <span className="t-meta" data-testid="member-role">{roleLabel(member.role)}</span>
        </p>
        <div className="t-body" data-testid="member-access">
          {lines.map((line) => (
            <p key={line} className={styles.line}>{line}</p>
          ))}
        </div>
        <p className={`${styles.meta} t-meta`} data-testid="member-source">{sourceLabel(member.source)}</p>
        <p className={`${styles.meta} t-meta`}>
          <span data-testid="member-last-login">{lastLoginLabel(member.lastLoginAt)}</span>
          {" · "}
          <span data-testid="member-sessions">{sessionsLabel(member.activeSessions)}</span>
          {member.lockedAt !== null ? (
            <>
              {" · "}
              <span data-testid="member-locked-at">{lockedAtLabel(member.lockedAt)}</span>
            </>
          ) : null}
        </p>
        <div className={styles.actions}>
          {actions.editAccess ? button("member-edit-access", copy.buttons.access, "access") : null}
          {actions.editUsername ? button("member-edit-username", copy.buttons.username, "username") : null}
          {actions.resetPassword ? button("member-reset-password", copy.buttons.reset, "reset") : null}
          {actions.lock ? button("member-lock", copy.buttons.lock, "lock") : null}
          {actions.unlock ? (
            <Button
              variant="ghost"
              data-testid="member-unlock"
              aria-describedby={usernameId}
              disabled={locked || unlock.isPending}
              onClick={() => {
                setRowError(null);
                unlock.mutate(member.id, { onError: (e) => fail((e as { status?: number }).status ?? 0, (e as { code?: string }).code ?? "network") });
              }}
            >
              {copy.buttons.unlock}
            </Button>
          ) : null}
          {member.isSelf ? (
            <span className="t-meta" data-testid="member-self-account">
              {copy.ownPassword}{" "}
              <Link to="/account">{copy.ownPasswordLink}</Link>.
            </span>
          ) : null}
        </div>
        {rowError !== null ? <p className={`${styles.error} t-meta`} role="alert" data-testid="member-row-error">{rowError}</p> : null}
        {temporaryPassword !== undefined ? (
          <TempPasswordResult username={member.username} password={temporaryPassword} onDone={() => onTemporaryPasswordDone(member.id)} />
        ) : null}
        {panel === "access" ? <div id={panelId}><AccessEditor member={member} onClose={close} onError={fail} /></div> : null}
        {panel === "lock" ? <LockConfirm member={member} id={panelId} onClose={close} onError={fail} /> : null}
        {panel === "reset" ? <ResetConfirm member={member} id={panelId} onClose={close} onTemporaryPassword={(p) => onTemporaryPassword(member.id, p)} onError={fail} /> : null}
        {panel === "username" ? <div id={panelId}><UsernameEditor member={member} onClose={close} /></div> : null}
      </div>
    </li>
  );
}
