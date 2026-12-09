import { useId, useRef } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { useCopy } from "../invites/use-copy.ts";
import { copy } from "./member-copy.ts";
import styles from "./MemberPanels.module.css";

interface TempPasswordResultProps {
  readonly username: string;
  readonly password: string;
  readonly onDone: () => void;
}

/** Kết quả đặt lại, hiện một lần: ô chỉ đọc, sao chép (cơ chế 058, không `execCommand`), nút Xong đóng vĩnh viễn. */
export function TempPasswordResult({ username, password, onDone }: TempPasswordResultProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const { state, copy: doCopy } = useCopy(() => inputRef.current);
  const inputId = useId();
  const headingId = useId();
  return (
    <div className={styles.panel} role="region" aria-labelledby={headingId} data-testid="member-temp-password-result">
      <p id={headingId} className="t-body-strong">{copy.tempTitle(username)}</p>
      <label htmlFor={inputId} className="sr-only">{copy.tempTitle(username)}</label>
      <div className={styles.urlRow}>
        <input
          id={inputId}
          ref={inputRef}
          readOnly
          value={password}
          className={`${styles.secret} ${state === "fallback" ? styles.secretSelected : ""}`}
          data-testid="member-temp-password"
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button data-testid="member-temp-password-copy" onClick={() => void doCopy(password)}>{copy.tempCopy}</Button>
      </div>
      <div role="status" className={styles.feedback}>
        {state === "copied" ? <span className={`${styles.ok} t-meta`} data-testid="member-temp-password-copied">{copy.tempCopied}</span> : null}
        {state === "fallback" ? <span className="t-meta" data-testid="member-temp-password-copy-hint">{copy.tempCopyHint}</span> : null}
      </div>
      <p className={`${styles.muted} t-meta`}>{copy.tempNote(username)}</p>
      <div className={styles.actions}>
        <Button variant="primary" data-testid="member-temp-password-done" onClick={onDone}>{copy.tempDone}</Button>
      </div>
    </div>
  );
}
