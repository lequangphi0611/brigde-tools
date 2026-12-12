import { useId, useState, type FormEvent } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { JiraSettingsCallError, type JiraSettingsDto } from "./api.ts";
import { copy } from "./jira-settings-copy.ts";
import { canCheck, checkResultView, isUnsaved, urlError, type CheckOutcome } from "./jira-settings-logic.ts";
import { useJiraCheck, useSaveJiraBaseUrl } from "./use-jira-settings.ts";
import styles from "./JiraSettings.module.css";

interface JiraUrlBlockProps {
  /** Địa chỉ đang lưu (GET/PUT). Cảnh báo http đi theo nó, không theo ô đang gõ. */
  readonly saved: JiraSettingsDto;
}

interface LastCheck {
  readonly outcome: CheckOutcome;
  readonly at: Date;
  /** Địa chỉ trong ô lúc bấm Kiểm tra (chỉ để so với địa chỉ đang lưu, không hiện). */
  readonly checked: string;
}

/**
 * Khối "Địa chỉ Jira": trạng thái, địa chỉ đang lưu, cảnh báo http, ô nhập (điền sẵn địa chỉ đang lưu), Lưu và Kiểm tra.
 * Câu lỗi giữ tới lần Lưu/Kiểm tra kế tiếp; Kiểm tra luôn gửi địa chỉ trong ô và không lưu gì.
 */
export function JiraUrlBlock({ saved }: JiraUrlBlockProps) {
  const save = useSaveJiraBaseUrl();
  const check = useJiraCheck();
  const [value, setValue] = useState(saved.baseUrl ?? "");
  const [error, setError] = useState<{ readonly reason: string; readonly message: string } | null>(null);
  const [savedNote, setSavedNote] = useState(false);
  const [last, setLast] = useState<LastCheck | null>(null);
  const headingId = useId();
  const inputId = useId();
  const hintId = useId();
  const changeHintId = useId();
  const errorId = useId();
  const busy = save.isPending || check.isPending;
  const state = saved.baseUrl === null ? "not_set" : "set";

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (busy) return;
    setError(null);
    setSavedNote(false);
    save.mutate(value, {
      onSuccess: (res) => {
        setValue(res.baseUrl ?? "");
        setSavedNote(true);
      },
      onError: (err) => {
        setError(err instanceof JiraSettingsCallError ? urlError(err.code, err.reason) : urlError("network", undefined));
      },
    });
  };

  const runCheck = (): void => {
    if (busy || !canCheck(value)) return;
    const checked = value;
    setError(null);
    setSavedNote(false);
    check.mutate(checked, {
      onSuccess: (res) => {
        if ("urlError" in res) {
          setLast(null);
          setError(urlError(res.urlError.code, res.urlError.reason));
        } else {
          setLast({ outcome: res.outcome, at: new Date(), checked });
        }
      },
    });
  };

  const result = last !== null ? checkResultView(last.outcome, last.at, isUnsaved(last.checked, saved.baseUrl)) : null;

  return (
    <section className={styles.block} aria-labelledby={headingId} data-testid="worklog-jira-block">
      <div className={styles.head}>
        <h2 id={headingId} className={`${styles.heading} t-title-section`}>{copy.blockTitle}</h2>
        <StatusBadge tone={state === "set" ? "ok" : "neutral"} data-testid="worklog-jira-state" data-state={state}>
          {copy.states[state]}
        </StatusBadge>
      </div>
      {saved.baseUrl !== null ? (
        <dl className={styles.facts}>
          <dt className="t-meta">{copy.savedLabel}</dt>
          <dd className={styles.mono} data-testid="worklog-jira-saved-url">{saved.baseUrl}</dd>
        </dl>
      ) : null}
      {saved.baseUrl !== null && saved.insecure ? (
        <Notice variant="warning" role="note" flush testId="worklog-jira-insecure" title={copy.insecureTitle}>
          <p>{copy.insecureBody}</p>
        </Notice>
      ) : null}
      <form className={styles.form} noValidate onSubmit={submit} data-testid="worklog-jira-form">
        <div className={styles.field}>
          <label htmlFor={inputId} className="t-label">{copy.inputLabel}</label>
          <input
            id={inputId}
            type="url"
            className={`${styles.input} ${error !== null ? styles.inputInvalid : ""}`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={copy.placeholder}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={error !== null ? "true" : undefined}
            aria-describedby={error !== null ? `${hintId} ${changeHintId} ${errorId}` : `${hintId} ${changeHintId}`}
            data-testid="worklog-jira-url-input"
          />
          <p id={hintId} className={`${styles.muted} t-meta`}>{copy.hint}</p>
          <p id={changeHintId} className={`${styles.muted} t-meta`} data-testid="worklog-jira-url-change-hint">{copy.urlChangeHint}</p>
          {error !== null ? (
            <p id={errorId} className={`${styles.error} t-meta`} role="alert" data-testid="worklog-jira-url-error" data-reason={error.reason}>
              {error.message}
            </p>
          ) : null}
        </div>
        <div className={styles.actions}>
          <Button type="submit" variant="primary" disabled={busy} aria-busy={save.isPending ? "true" : undefined} data-testid="worklog-jira-save">
            {save.isPending ? copy.saving : copy.save}
          </Button>
          <Button variant="secondary" onClick={runCheck} disabled={busy || !canCheck(value)} aria-busy={check.isPending ? "true" : undefined} data-testid="worklog-jira-check">
            {check.isPending ? copy.checking : copy.check}
          </Button>
          {check.isPending ? <span className={`${styles.muted} t-meta`}>{copy.checkingNote}</span> : null}
        </div>
        <div role="status" className={styles.feedback}>
          {savedNote ? <p className={`${styles.ok} t-meta`} data-testid="worklog-jira-saved-note">{copy.savedNote}</p> : null}
        </div>
        <p className={`${styles.muted} t-meta`}>{copy.checkDescription}</p>
      </form>
      {result !== null ? (
        <Notice variant={result.tone} role={result.role} flush testId="worklog-jira-check-result" title={result.title} {...result.attrs}>
          {result.body.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </Notice>
      ) : null}
    </section>
  );
}
