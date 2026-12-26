import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { formatVnDateTime } from "../../../../shared/lib/format-time.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { mayTakeFocus } from "../../shared/may-take-focus.ts";
import { DeleteTokenConfirm } from "./DeleteTokenConfirm.tsx";
import { copy } from "./slack-connections-copy.ts";
import { badgeTone, cardLayout, checkLineView, saveErrorView, type CheckLine, type ConnectionDto, type SaveFailure } from "./slack-connections-logic.ts";
import { useCheckToken, useReadConnection, useSaveToken } from "./use-slack-connections.ts";
import styles from "./SlackConnections.module.css";

interface ConnectionCardProps {
  readonly connection: ConnectionDto;
  /** Cả danh sách: câu `workspace_mismatch` nêu tên workspace khác. */
  readonly connections: readonly ConnectionDto[];
  /** Server báo workspace không còn; thẻ này (`card`) sắp hoặc đã rời trang. */
  readonly onGone: (connection: ConnectionDto, card: HTMLLIElement | null) => void;
  readonly onShowRevoke: () => void;
}

/** Câu trong vùng `role="status"` của thẻ: mỗi lúc một câu. */
type Note = { readonly kind: "saved"; readonly replaced: boolean } | { readonly kind: "deleted" } | { readonly kind: "check"; readonly line: CheckLine } | null;

type FocusTarget = "input" | "title" | "check" | "replace" | "remove";

/** Thẻ một workspace: trạng thái, dạng che, Kiểm tra lại, Thay, Xoá và ô dán token. Token chỉ ở state của ô và một `PUT`. */
export function ConnectionCard({ connection, connections, onGone, onShowRevoke }: ConnectionCardProps) {
  const { workspaceId, name, host, state } = connection;
  const [token, setToken] = useState("");
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const save = useSaveToken(workspaceId, () => tokenRef.current);
  const check = useCheckToken(workspaceId);
  const readConnection = useReadConnection();
  const [replacing, setReplacing] = useState(false);
  const [failure, setFailure] = useState<SaveFailure | null>(null);
  const [note, setNote] = useState<Note>(null);
  const [confirming, setConfirming] = useState(false);
  const [focusTarget, setFocusTarget] = useState<FocusTarget | null>(null);
  const sending = useRef(false);
  // Không đặt lại `null` khi thẻ rời trang: `onGone` còn cần hỏi focus có nằm trong thẻ vừa gỡ không.
  const cardRef = useRef<HTMLLIElement | null>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const checkSlot = useRef<HTMLSpanElement>(null);
  const replaceSlot = useRef<HTMLSpanElement>(null);
  const removeSlot = useRef<HTMLSpanElement>(null);
  const titleId = useId();
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const busy = save.isPending || check.isPending;
  const layout = cardLayout(connection, replacing);
  // Token mất (kể cả do nơi khác xoá) thì hộp xoá đóng hẳn, không tự hiện lại khi kết nối trở lại.
  if (confirming && state === "not_connected") setConfirming(false);

  // Focus sau khi thẻ đã vẽ đúng trạng thái mới nhất trong cache và các nút đã bật lại (nút đang `disabled` không nhận focus).
  useEffect(() => {
    if (focusTarget === null || busy) return;
    const latest = readConnection(workspaceId);
    if (latest !== undefined && latest !== connection) return;
    const buttonIn = (slot: HTMLSpanElement | null) => slot?.querySelector("button") ?? null;
    const target =
      focusTarget === "input"
        ? inputRef.current
        : focusTarget === "check"
          ? buttonIn(checkSlot.current)
          : focusTarget === "replace"
            ? buttonIn(replaceSlot.current)
            : focusTarget === "remove"
              ? buttonIn(removeSlot.current)
              : null;
    if (mayTakeFocus<Node>(document.activeElement, document.body, cardRef.current)) (target ?? titleRef.current)?.focus();
    setFocusTarget(null);
  }, [focusTarget, busy, connection, readConnection, workspaceId]);

  const clearForm = (): void => {
    setToken("");
    setFailure(null);
  };

  const submit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (sending.current || busy || token.trim() === "") return;
    sending.current = true;
    const stateAtSave = state;
    setFailure(null);
    setNote(null);
    const outcome = await save.mutateAsync();
    sending.current = false;
    if (outcome.ok) {
      clearForm();
      setReplacing(false);
      setNote({ kind: "saved", replaced: stateAtSave === "connected" });
      setFocusTarget("title");
    } else if (outcome.code === "workspace_not_found") {
      onGone(connection, cardRef.current);
    } else {
      setFailure({ code: outcome.code, check: outcome.check, stateAtSave });
      setFocusTarget("input");
    }
  };

  const runCheck = async (): Promise<void> => {
    if (sending.current || busy) return;
    sending.current = true;
    setNote(null);
    const outcome = await check.mutateAsync();
    sending.current = false;
    if (outcome.ok) {
      // Ô dán ẩn đi khi kết nối tự về "Đã kết nối": token và câu lỗi cũ không giữ lại.
      if (readConnection(workspaceId)?.state === "connected") clearForm();
      setReplacing(false);
      setNote({ kind: "check", line: { kind: "checked", check: outcome.check } });
    } else if (outcome.code === "workspace_not_found") {
      onGone(connection, cardRef.current);
      return;
    } else if (outcome.code !== "secret_unreadable") {
      setNote({ kind: "check", line: { kind: outcome.code === "not_connected" ? "gone" : "failed" } });
    }
    setFocusTarget("check");
  };

  const errorView = failure !== null ? saveErrorView(failure, connection, connections) : null;
  const checkView = note?.kind === "check" ? checkLineView(note.line, connection, connections) : null;
  const reason = connection.state === "needs_reentry" ? connection.reason : undefined;
  const mode = layout.form;

  return (
    <li
      ref={(el) => {
        if (el !== null) cardRef.current = el;
      }}
      className={styles.block}
      aria-labelledby={titleId}
      data-testid="catchup-connection"
      data-workspace-id={workspaceId}
      data-state={state}
      {...(reason !== undefined ? { "data-reason": reason } : {})}
    >
      <div className={styles.head}>
        <h3 id={titleId} ref={titleRef} tabIndex={-1} className={`${styles.heading} ${styles.wrap} t-body-strong`} data-testid="catchup-connection-name">{name}</h3>
        <StatusBadge tone={badgeTone(state)} data-testid="catchup-connection-state" data-state={state}>{copy.states[state]}</StatusBadge>
        <p className={`${styles.host} t-meta`} data-testid="catchup-connection-host">{host}</p>
        {layout.actions !== null ? (
          <div className={`${styles.actions} ${styles.headActions}`}>
            {layout.actions.check ? (
              <span ref={checkSlot}>
                <Button
                  disabled={busy}
                  aria-busy={check.isPending ? "true" : undefined}
                  aria-label={check.isPending ? undefined : copy.checkLabel(name)}
                  onClick={() => void runCheck()}
                  data-testid="catchup-connection-check"
                >
                  {check.isPending ? copy.checking : copy.check}
                </Button>
              </span>
            ) : null}
            {layout.actions.replace ? (
              <span ref={replaceSlot}>
                <Button
                  disabled={busy}
                  aria-label={copy.replaceLabel(name)}
                  onClick={() => {
                    clearForm();
                    setNote(null);
                    setReplacing(true);
                    setFocusTarget("input");
                  }}
                  data-testid="catchup-connection-replace"
                >
                  {copy.replace}
                </Button>
              </span>
            ) : null}
            <span ref={removeSlot}>
              <Button
                variant="ghost"
                disabled={busy}
                aria-label={copy.removeLabel(name)}
                onClick={() => {
                  setNote(null);
                  setConfirming(true);
                }}
                data-testid="catchup-connection-delete"
              >
                {copy.remove}
              </Button>
            </span>
          </div>
        ) : null}
      </div>

      {reason !== undefined ? (
        <Notice variant="warning" role="note" flush testId="catchup-connection-reentry" data-reason={reason} title={copy.reentry[reason].title}>
          <p>{copy.reentry[reason].body}</p>
        </Notice>
      ) : null}

      {connection.state !== "not_connected" ? (
        <dl className={`${styles.facts} t-body`}>
          <div>
            <dt className="t-meta">{copy.facts.token}</dt>
            <dd data-testid="catchup-connection-token">
              <span className={styles.mono}>{connection.tokenHint}</span>
              {connection.state === "needs_reentry" ? <span className={styles.warn}>{copy.facts.unusable}</span> : null}
            </dd>
          </div>
          <div>
            <dt className="t-meta">{copy.facts.savedAt}</dt>
            <dd data-testid="catchup-connection-saved-at">{formatVnDateTime(connection.savedAt)}</dd>
          </div>
          <div>
            <dt className="t-meta">{copy.facts.checkedAt}</dt>
            <dd data-testid="catchup-connection-checked-at">{formatVnDateTime(connection.checkedAt)}</dd>
          </div>
        </dl>
      ) : null}

      <div role="status">
        {note?.kind === "saved" && state === "connected" ? (
          <p className={`${styles.ok} t-meta`} data-testid="catchup-connection-saved-note">{note.replaced ? copy.savedReplaced : copy.savedNew(name)}</p>
        ) : null}
        {checkView !== null ? (
          <p
            className={`${checkView.result === "ok" ? styles.ok : checkView.result === "kept" || checkView.result === "gone" ? styles.warn : styles.error} t-meta`}
            data-testid="catchup-connection-check-result"
            data-result={checkView.result}
            {...(checkView.reason !== undefined ? { "data-reason": checkView.reason } : {})}
          >
            {checkView.message}
          </p>
        ) : null}
        {note?.kind === "deleted" && state === "not_connected" ? (
          <Notice
            variant="warning"
            flush
            testId="catchup-connection-deleted"
            title={copy.deletedTitle}
            actions={<Button data-testid="catchup-connection-revoke-help" onClick={onShowRevoke}>{copy.revokeHelp}</Button>}
          >
            <p>{copy.deletedBody(name)}</p>
          </Notice>
        ) : null}
      </div>

      {mode !== null ? (
        <form className={styles.form} noValidate onSubmit={(e) => void submit(e)} data-testid="catchup-connection-form" data-mode={mode}>
          <div className={styles.field}>
            <label htmlFor={inputId} className={`${styles.wrap} t-label`}>{copy.label[mode](name)}</label>
            <input
              id={inputId}
              ref={inputRef}
              type="password"
              autoComplete="off"
              spellCheck={false}
              className={`${styles.input} ${errorView?.invalid === true ? styles.inputInvalid : ""}`}
              value={token}
              readOnly={busy}
              onChange={(e) => setToken(e.target.value)}
              aria-invalid={errorView?.invalid === true ? "true" : undefined}
              aria-describedby={errorView !== null ? `${hintId} ${errorId}` : hintId}
              data-testid="catchup-connection-token-input"
            />
            <p id={hintId} className={`${styles.muted} t-meta`}>{copy.hint[mode]}</p>
            {errorView !== null ? (
              <p
                id={errorId}
                className={`${styles.error} t-meta`}
                role="alert"
                data-testid="catchup-connection-error"
                data-error={errorView.code}
                {...(errorView.reason !== undefined ? { "data-reason": errorView.reason } : {})}
              >
                {errorView.message}
              </p>
            ) : null}
          </div>
          <div className={styles.actions}>
            <Button type="submit" variant="primary" disabled={busy || token.trim() === ""} aria-busy={save.isPending ? "true" : undefined} data-testid="catchup-connection-save">
              {save.isPending ? copy.saving : copy.save[mode]}
            </Button>
            {mode === "replace" ? (
              <Button
                disabled={busy}
                onClick={() => {
                  clearForm();
                  setReplacing(false);
                  setFocusTarget("replace");
                }}
                data-testid="catchup-connection-replace-cancel"
              >
                {copy.cancel}
              </Button>
            ) : null}
          </div>
        </form>
      ) : null}

      {confirming && connection.state !== "not_connected" ? (
        <DeleteTokenConfirm
          workspaceId={workspaceId}
          name={name}
          host={host}
          tokenHint={connection.tokenHint}
          onCancel={() => {
            setConfirming(false);
            setFocusTarget("remove");
          }}
          onDeleted={() => {
            setConfirming(false);
            clearForm();
            setReplacing(false);
            setNote({ kind: "deleted" });
            setFocusTarget("title");
          }}
          onGone={() => onGone(connection, cardRef.current)}
        />
      ) : null}
    </li>
  );
}
