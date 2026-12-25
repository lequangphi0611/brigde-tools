import { useId, useRef, useState, type FormEvent } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { CatchupCallError, type SettingsDto } from "./api.ts";
import { copy } from "./source-settings-copy.ts";
import { domainBlockView, domainErrorView, visibleDomainError, type DomainError } from "./source-settings-logic.ts";
import { useFocusRequest } from "../../shared/use-focus-request.ts";
import { useSaveDomain } from "./use-source-settings.ts";
import styles from "./SourceSettings.module.css";

interface DomainBlockProps {
  readonly view: SettingsDto;
}

/** Khối "Domain Slack": địa chỉ đang lưu và form đặt / đổi. Còn workspace thì không có form, chỉ câu giải thích. */
export function DomainBlock({ view }: DomainBlockProps) {
  const save = useSaveDomain();
  const [value, setValue] = useState("");
  const [error, setError] = useState<DomainError | null>(null);
  const [savedNote, setSavedNote] = useState(false);
  const sending = useRef(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const requestFocus = useFocusRequest();
  const headingId = useId();
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();
  const d = copy.domain;
  const block = domainBlockView(view);
  const shown = visibleDomainError(error, view.workspaces.length);

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (sending.current) return;
    sending.current = true;
    setError(null);
    setSavedNote(false);
    save.mutate(value, {
      onSuccess: () => {
        setValue("");
        setSavedNote(true);
        requestFocus(inputRef);
      },
      onError: (err) => {
        const next = domainErrorView(err instanceof CatchupCallError ? err.code : "network");
        setError(next);
        if (next.field) requestFocus(inputRef);
        // Workspace vừa được thêm ở nơi khác: form biến mất.
        else if (next.code === "workspaces_exist") requestFocus(headingRef);
      },
      onSettled: () => {
        sending.current = false;
      },
    });
  };

  const errorLine =
    shown !== null ? (
      <p id={errorId} className={`${styles.error} t-meta`} role="alert" data-testid="catchup-domain-error" data-error={shown.code}>
        {shown.message}
      </p>
    ) : null;

  return (
    <section className={styles.block} aria-labelledby={headingId} data-testid="catchup-domain-block">
      <div className={styles.head}>
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className={`${styles.heading} t-title-section`}>{d.title}</h2>
        <StatusBadge tone={block.state === "set" ? "ok" : "neutral"} data-testid="catchup-domain-state" data-state={block.state}>
          {d.states[block.state]}
        </StatusBadge>
      </div>
      <p className={`${styles.muted} t-meta`}>{d.description}</p>
      {view.domain !== null ? (
        <dl className={styles.facts}>
          <dt className="t-meta">{d.savedLabel}</dt>
          <dd className={styles.mono} data-testid="catchup-domain-saved">{view.domain}</dd>
        </dl>
      ) : null}
      {block.form !== null ? (
        <form className={styles.form} noValidate onSubmit={submit} data-testid="catchup-domain-form">
          <div className={styles.field}>
            <label htmlFor={inputId} className="t-label">{d.label[block.form]}</label>
            <input
              id={inputId}
              ref={inputRef}
              className={`${styles.input} ${shown?.field === true ? styles.inputInvalid : ""}`}
              value={value}
              onChange={(e) => setValue(e.target.value)}
              readOnly={save.isPending}
              placeholder={d.placeholder}
              autoComplete="off"
              spellCheck={false}
              aria-invalid={shown?.field === true ? "true" : undefined}
              aria-describedby={shown !== null ? `${hintId} ${errorId}` : hintId}
              data-testid="catchup-domain-input"
            />
            <p id={hintId} className={`${styles.muted} t-meta`}>{d.hint}</p>
            {errorLine}
          </div>
          <div className={styles.actions}>
            <Button
              type="submit"
              variant={block.form === "new" ? "primary" : "secondary"}
              disabled={save.isPending}
              aria-busy={save.isPending ? "true" : undefined}
              data-testid="catchup-domain-save"
            >
              {save.isPending ? d.saving : d.save[block.form]}
            </Button>
          </div>
        </form>
      ) : (
        <>
          <p className={`${styles.muted} t-meta`} data-testid="catchup-domain-locked">{d.locked}</p>
          {errorLine}
        </>
      )}
      <div role="status">
        {savedNote ? <p className={`${styles.ok} t-meta`} data-testid="catchup-domain-saved-note">{d.savedNote}</p> : null}
      </div>
    </section>
  );
}
