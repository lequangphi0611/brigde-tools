import { useId, useRef } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import { Dialog } from "../../../shared/ui/Dialog.tsx";
import { useCopy } from "../../../shared/lib/use-copy.ts";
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
  const noteId = useId();
  return (
    <Dialog testId="member-temp-password-result" labelledBy={headingId} describedBy={noteId} dismissible={false} initialFocus={['[data-testid="member-temp-password-copy"]']}>
      <h2 id={headingId} className={`${styles.title} t-title-section`}>{copy.tempTitle(username)}</h2>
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
      <p id={noteId} className="t-body">{copy.tempNote(username)}</p>
      <div className={styles.actions}>
        <Button variant="primary" data-testid="member-temp-password-done" onClick={onDone}>{copy.tempDone}</Button>
      </div>
    </Dialog>
  );
}
