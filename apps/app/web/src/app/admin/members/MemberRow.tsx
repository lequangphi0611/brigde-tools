import { Link } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { IconLock, IconWarn } from "../../../shared/ui/Icons.tsx";
import { StatusBadge, type StatusTone } from "../../../shared/ui/StatusBadge.tsx";
import { MenuButton, MenuItem, MenuSeparator, menuItemClass } from "../../../shared/ui/MenuButton.tsx";
import { tools as registry } from "../../tool-registry.ts";
import { toolDisplayName } from "../invites/invite-logic.ts";
import type { MemberDto } from "./api.ts";
import { AccessEditor } from "./AccessEditor.tsx";
import { LockConfirm } from "./LockConfirm.tsx";
import { copy } from "./member-copy.ts";
import { accessLines, lastLoginCell, lockedAtLabel, memberMenu, memberStatusLabel, roleLabel, rowErrorText, sessionsCell, sourceCell, type MemberMenuItem } from "./member-logic.ts";
import { ResetConfirm } from "./ResetConfirm.tsx";
import { RoleConfirm } from "./RoleConfirm.tsx";
import { TempPasswordResult } from "./TempPasswordResult.tsx";
import { UsernameEditor } from "./UsernameEditor.tsx";
import { useUnlock } from "./use-members.ts";
import styles from "./MemberRow.module.css";

type Panel = "access" | "lock" | "reset" | "username" | "promote" | "demote";

interface MemberRowProps {
  readonly member: MemberDto;
  /** Mật khẩu tạm đang hiện của member này (state do trang giữ theo id). */
  readonly temporaryPassword: string | undefined;
  readonly onTemporaryPassword: (id: number, password: string) => void;
  readonly onTemporaryPasswordDone: (id: number) => void;
  /** Menu ⋯ của hàng này đang mở (trang giữ để mỗi lúc chỉ một menu mở). */
  readonly menuOpen: boolean;
  readonly onMenuOpenChange: (id: number, open: boolean) => void;
}

const statusTone = { active: "ok", password_change_required: "warning", locked: "neutral" } as const satisfies Record<MemberDto["status"], StatusTone>;
const menuLabel: Record<MemberMenuItem, string> = {
  "edit-access": copy.buttons.access,
  "edit-username": copy.buttons.username,
  "reset-password": copy.buttons.reset,
  lock: copy.buttons.lock,
  unlock: copy.buttons.unlock,
  "self-account": copy.ownPassword,
  promote: copy.promote,
  demote: copy.demote,
};

/** Một tài khoản: một hàng bảng (thẻ ở màn hẹp), thao tác qua menu ⋯ và hộp thoại đặt trong ô cuối của chính hàng. */
export function MemberRow({ member, temporaryPassword, onTemporaryPassword, onTemporaryPasswordDone, menuOpen, onMenuOpenChange }: MemberRowProps) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [unlockedNote, setUnlockedNote] = useState("");
  const rowRef = useRef<HTMLTableRowElement>(null);
  const gone = useRef(false);
  const unlock = useUnlock();
  const usernameId = `member-username-${member.id}`;
  const groups = memberMenu(member);
  const lines = accessLines(member.access, (id) => toolDisplayName(registry, id));
  const source = sourceCell(member.source);
  const sessions = sessionsCell(member.activeSessions);
  useEffect(() => {
    if (unlockedNote === "") return;
    const t = setTimeout(() => setUnlockedNote(""), 5000);
    return () => clearTimeout(t);
  }, [unlockedNote]);
  const dialogOpen = panel !== null || temporaryPassword !== undefined;

  const focusActions = (): void => rowRef.current?.querySelector<HTMLElement>('[data-testid="member-actions"]')?.focus();
  // Hộp đóng (mọi lý do; đặt lại → kết quả không tính vì hộp kết quả mở ngay) → trả focus về nút ⋯; hàng không còn → h1.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !dialogOpen) {
      if (gone.current) focusHeading();
      else focusActions();
    }
    wasOpen.current = dialogOpen;
  }, [dialogOpen]);

  const focusHeading = (): void => document.querySelector<HTMLElement>("h1")?.focus();
  const close = (): void => setPanel(null);
  const closeRole = (done: boolean): void => {
    if (done) setUnlockedNote(panel === "promote" ? copy.promoted(member.username) : copy.demoted(member.username));
    setPanel(null);
  };
  const fail = (status: number, code: string): void => {
    setRowError(rowErrorText(status, code));
    if (status === 404 || code === "member_not_found") {
      gone.current = true; // hộp đang mở sẽ đóng ngay sau đó, effect ở trên đưa focus về h1
      if (!dialogOpen) focusHeading();
    }
  };

  const choose = (item: MemberMenuItem): void => {
    onMenuOpenChange(member.id, false);
    setRowError(null);
    setUnlockedNote("");
    if (item === "edit-access") setPanel("access");
    else if (item === "edit-username") setPanel("username");
    else if (item === "reset-password") setPanel("reset");
    else if (item === "lock") setPanel("lock");
    else if (item === "promote") setPanel("promote");
    else if (item === "demote") setPanel("demote");
    else if (item === "unlock") {
      unlock.mutate(member.id, {
        onSuccess: () => {
          setUnlockedNote(copy.unlocked(member.username));
          focusActions();
        },
        onError: (e) => fail((e as { status?: number }).status ?? 0, (e as { code?: string }).code ?? "network"),
      });
    }
  };

  const label = (text: string) => <span className={`${styles.label} t-label`}>{text}</span>;

  return (
    <tr ref={rowRef} className={`${styles.row} ${menuOpen ? styles.active : ""}`} data-testid="member-row" data-member-id={String(member.id)} data-role={member.role} data-status={member.status}>
      <td className={styles.name}>
        <div className={styles.line}>
          <span id={usernameId} className="t-body-strong" data-testid="member-username">{member.username}</span>
          {member.isSelf ? <StatusBadge tone="accent" data-testid="member-self">{copy.you}</StatusBadge> : null}
        </div>
        <div className={`${styles.meta} t-meta`} data-testid="member-role">{roleLabel(member.role)}</div>
        {/* 191 A8: câu báo sau thao tác (mở khoá, đổi vai) hiện ngay trong hàng; rỗng thì chỉ còn là vùng báo. */}
        <div className={unlockedNote === "" ? "sr-only" : `${styles.note} t-meta`} role="status" data-testid="member-actions-status">{unlockedNote}</div>
        {rowError !== null ? (
          <p className={`${styles.error} t-meta`} role="alert" data-testid="member-row-error">
            <IconWarn size={12} />
            {rowError}
          </p>
        ) : null}
      </td>
      <td className={styles.cell}>
        {label(copy.columns.status)}
        <div>
          <StatusBadge tone={statusTone[member.status]} data-testid="member-status">
            {member.status === "locked" ? <IconLock size={12} /> : null}
            {memberStatusLabel(member.status)}
          </StatusBadge>
          {member.lockedAt !== null ? <div className={`${styles.meta} ${styles.oneLine} t-meta`} title={lockedAtLabel(member.lockedAt)} data-testid="member-locked-at">{lockedAtLabel(member.lockedAt)}</div> : null}
        </div>
      </td>
      <td className={styles.cell}>
        {label(copy.columns.access)}
        <div className="t-meta" data-testid="member-access">
          {lines.map((line) => (
            <p key={line} className={styles.access}>{line}</p>
          ))}
        </div>
      </td>
      <td className={styles.cell}>
        {label(copy.columns.source)}
        <div>
          <div className={`${styles.oneLine} t-meta`} title={source.main} data-testid="member-source">{source.main}</div>
          {source.detail !== null ? <div className={`${styles.meta} ${styles.oneLine} t-meta`} title={source.detail} data-testid="member-source-detail">{source.detail}</div> : null}
        </div>
      </td>
      <td className={styles.cell}>
        {label(copy.columns.lastLogin)}
        <div>
          <div className={`${styles.oneLine} t-meta`} title={lastLoginCell(member.lastLoginAt)} data-testid="member-last-login">{lastLoginCell(member.lastLoginAt)}</div>
          {sessions !== null ? <div className={`${styles.meta} ${styles.oneLine} t-meta`} title={sessions} data-testid="member-sessions">{sessions}</div> : null}
        </div>
      </td>
      <td className={styles.actions}>
        <MenuButton
          idBase={`member-${member.id}`}
          label={copy.actionsLabel(member.username)}
          buttonTestId="member-actions"
          menuTestId="member-actions-menu"
          open={menuOpen}
          onOpenChange={(open) => onMenuOpenChange(member.id, open)}
        >
          {groups.map((group, i) => (
            <div key={group.join()} role="none">
              {i > 0 ? <MenuSeparator /> : null}
              {group.map((item) =>
                item === "self-account" ? (
                  <Link key={item} to="/account" role="menuitem" tabIndex={-1} className={`${menuItemClass} t-ui`} data-testid="member-self-account" onClick={() => onMenuOpenChange(member.id, false)}>
                    {menuLabel[item]}
                  </Link>
                ) : (
                  <MenuItem key={item} data-testid={`member-${item}`} onClick={() => choose(item)}>{menuLabel[item]}</MenuItem>
                ),
              )}
            </div>
          ))}
        </MenuButton>
        {panel === "access" ? <AccessEditor member={member} onClose={close} onError={fail} /> : null}
        {panel === "lock" ? <LockConfirm member={member} onClose={close} onError={fail} /> : null}
        {panel === "reset" ? <ResetConfirm member={member} onClose={close} onTemporaryPassword={(p) => onTemporaryPassword(member.id, p)} onError={fail} /> : null}
        {panel === "promote" || panel === "demote" ? <RoleConfirm member={member} direction={panel} onClose={closeRole} onError={fail} /> : null}
        {panel === "username" ? <UsernameEditor member={member} onClose={close} /> : null}
        {temporaryPassword !== undefined ? (
          <TempPasswordResult username={member.username} password={temporaryPassword} onDone={() => onTemporaryPasswordDone(member.id)} />
        ) : null}
      </td>
    </tr>
  );
}
