import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Dialog } from "../../../shared/ui/Dialog.tsx";
import type { MemberDto } from "./api.ts";
import { copy } from "./member-copy.ts";
import { usernameErrorText } from "./member-logic.ts";
import { useChangeUsername } from "./use-members.ts";
import styles from "./MemberPanels.module.css";

interface UsernameEditorProps {
  readonly member: MemberDto;
  readonly onClose: () => void;
}

/** Hộp thoại "Sửa username": lỗi hiện ngay trong hộp (không đóng), danh sách được tải lại khi 409/404. */
export function UsernameEditor({ member, onClose }: UsernameEditorProps) {
  const change = useChangeUsername(member.isSelf);
  const [value, setValue] = useState(member.username);
  const [error, setError] = useState<{ readonly message: string; readonly hint?: string } | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const inputId = useId();
  const errorId = useId();
  const headingId = useId();
  useEffect(() => inputRef.current?.select(), []);

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    if (change.isPending) return;
    setError(null);
    change.mutate(
      { id: member.id, username: value.trim() },
      {
        onSuccess: onClose,
        onError: (e) => {
          const err = e as { status?: number; code?: string };
          setError(usernameErrorText(err.code ?? "network", err.status ?? 0));
          inputRef.current?.focus();
        },
      },
    );
  };

  return (
    <Dialog testId="member-username-editor" labelledBy={headingId} initialFocus={['[data-testid="member-username-input"]']} onDismiss={onClose}>
      <form className={styles.form} noValidate onSubmit={submit}>
        <h2 id={headingId} className={`${styles.title} t-title-section`}>{copy.usernameTitle(member.username)}</h2>
        <label className={styles.field}>
          <span className="t-label">{copy.usernameLabel}</span>
          <input
            ref={inputRef}
            className={`${styles.input} ${error ? styles.inputInvalid : ""}`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            data-testid="member-username-input"
            autoComplete="off"
            spellCheck={false}
            aria-invalid={error ? "true" : undefined}
            aria-describedby={error ? errorId : undefined}
          />
        </label>
        <p className={`${styles.muted} t-meta`}>{member.isSelf ? copy.usernameHintSelf : copy.usernameHint}</p>
        {error ? (
          <div id={errorId} role="alert" data-testid="member-username-error">
            <p className={`${styles.error} t-meta`}>{error.message}</p>
            {error.hint !== undefined ? <p className={`${styles.muted} t-meta`}>{error.hint}</p> : null}
          </div>
        ) : null}
        <div className={styles.actions}>
          <Button variant="primary" type="submit" data-testid="member-username-save" disabled={change.isPending} aria-busy={change.isPending ? "true" : undefined}>{copy.usernameSave}</Button>
          <Button variant="secondary" data-testid="member-username-cancel" onClick={onClose}>{copy.cancel}</Button>
        </div>
      </form>
    </Dialog>
  );
}
