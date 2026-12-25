import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import { formatTime } from "../../../shared/lib/format-time.ts";
import { InviteCallError, type InviteDto } from "./api.ts";
import { copy } from "./invite-copy.ts";
import { grantLine, joinedLabel, rowActions, statusLabel, toolDisplayName } from "./invite-logic.ts";
import { tools as registry } from "../../tool-registry.ts";
import { useCopy } from "../../../shared/lib/use-copy.ts";
import { useStopInvite } from "./use-invites.ts";
import styles from "./InviteRow.module.css";

function rowMeta(invite: InviteDto): string {
  const created = `Tạo lúc ${formatTime(invite.createdAt)} bởi ${invite.createdBy ?? copy.createdByUnknown}`;
  if (invite.status === "stopped" && invite.stoppedAt !== null) return `${created} · Đã dừng lúc ${formatTime(invite.stoppedAt)}`;
  return invite.expiresAt === null ? `${created} · Không hạn` : `${created} · Hết hạn lúc ${formatTime(invite.expiresAt)}`;
}

/** Một link mời trong danh sách: trạng thái, quyền (chỉ đọc), sao chép lại và dừng mời (xác nhận tại hàng). */
export function InviteRow({ invite }: { readonly invite: InviteDto }) {
  const rootRef = useRef<HTMLLIElement>(null);
  const urlRef = useRef<HTMLSpanElement>(null);
  const { state, copy: doCopy } = useCopy(() => urlRef.current);
  const stop = useStopInvite();
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmId = useId();
  const actions = rowActions(invite.status);

  useEffect(() => {
    if (confirming) rootRef.current?.querySelector<HTMLButtonElement>('[data-testid="invite-stop-cancel"]')?.focus();
  }, [confirming]);

  const keep = (): void => {
    setConfirming(false);
    rootRef.current?.querySelector<HTMLButtonElement>('[data-testid="invite-row-stop"]')?.focus();
  };
  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === "Escape") {
      e.stopPropagation();
      keep();
    }
  };
  const onConfirm = (): void => {
    setError(null);
    stop.mutate(invite.id, {
      onSettled: () => setConfirming(false),
      onError: (e) => setError(e instanceof InviteCallError && e.code === "invite_not_active" ? copy.stopNotActive : copy.stopFailed),
    });
  };

  const summary = invite.tools.map((t) => grantLine(t, (id) => toolDisplayName(registry, id)));
  return (
    <li ref={rootRef} className={styles.row} data-testid="invite-row" data-status={invite.status} data-invite-id={String(invite.id)}>
      <span className={styles.badgeCell}>
        <StatusBadge tone={invite.status === "active" ? "ok" : "neutral"}>{statusLabel(invite.status)}</StatusBadge>
      </span>
      <div className={styles.main}>
        {summary.map((line, i) => (
          <p key={invite.tools[i]?.tool ?? i} className="t-body" data-testid="invite-row-tool" data-tool={invite.tools[i]?.tool}>{line}</p>
        ))}
        <p className={`${styles.meta} t-meta`}>
          {rowMeta(invite)} · <span data-testid="invite-row-joined" data-count={String(invite.joinedCount)}>{joinedLabel(invite.joinedCount)}</span>
        </p>
        {actions.copy && invite.url !== null ? (
          <p className={styles.urlLine}>
            <span ref={urlRef} className={`${styles.url} ${state === "fallback" ? styles.urlSelected : ""} t-meta`} data-testid="invite-row-url">{invite.url}</span>
          </p>
        ) : null}
        <div role="status" className={styles.feedback}>
          {state === "copied" ? <span className={`${styles.ok} t-meta`} data-testid="invite-row-copied">{copy.copied}</span> : null}
          {state === "fallback" ? <span className="t-meta" data-testid="invite-row-copy-hint">{copy.copyFallback}</span> : null}
        </div>
        {error !== null ? <p className={`${styles.error} t-meta`} role="alert" data-testid="invite-row-error">{error}</p> : null}
      </div>
      {actions.copy || actions.stop ? (
        <div className={styles.actions}>
          {actions.copy && invite.url !== null ? (
            <Button data-testid="invite-row-copy" onClick={() => void doCopy(invite.url ?? "")}>{copy.rowCopy}</Button>
          ) : null}
          {actions.stop ? (
            <Button variant="ghost" data-testid="invite-row-stop" aria-expanded={confirming} aria-controls={confirmId} onClick={() => setConfirming((c) => !c)}>
              {copy.rowStop}
            </Button>
          ) : null}
        </div>
      ) : null}
      {confirming ? (
        <div className={styles.confirm} id={confirmId} role="group" aria-label={copy.stopTitle} data-testid="invite-stop" onKeyDown={onKeyDown}>
          <p className="t-body-strong">{copy.stopTitle}</p>
          <p className="t-meta">{copy.stopBody}</p>
          <div className={styles.confirmActions}>
            <Button variant="primary" data-testid="invite-stop-confirm" disabled={stop.isPending} aria-busy={stop.isPending ? "true" : undefined} onClick={onConfirm}>
              {copy.stopConfirm}
            </Button>
            <Button variant="ghost" data-testid="invite-stop-cancel" onClick={keep}>{copy.stopCancel}</Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}
