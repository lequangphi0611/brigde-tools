import { useEffect, useId, useRef, useState, type FormEvent, type Ref } from "react";
import { Button } from "../../../shared/ui/Button.tsx";
import type { Thresholds } from "./api.ts";
import { usageCopy } from "./usage-copy.ts";
import { parseThreshold, THRESHOLD_LIMITS } from "./usage-logic.ts";
import { useSaveThresholds } from "./use-usage.ts";
import styles from "./UsagePage.module.css";

const copy = usageCopy.form;

/** Dòng nêu hai mốc; bấm "Đổi mốc" thì form thay đúng chỗ đó. */
export function ThresholdsBlock({ thresholds }: { readonly thresholds: Thresholds }) {
  const [open, setOpen] = useState(false);
  const [saved, setSaved] = useState(false);
  const editButton = useRef<HTMLSpanElement>(null);
  const returnFocus = useRef(false);
  useEffect(() => {
    if (open || !returnFocus.current) return;
    returnFocus.current = false;
    editButton.current?.querySelector("button")?.focus();
  }, [open]);
  const close = (reranked: boolean): void => {
    returnFocus.current = true;
    setSaved(reranked);
    setOpen(false);
  };
  return (
    <div className={styles.thresholds} data-testid="usage-thresholds">
      {open ? (
        <ThresholdsForm thresholds={thresholds} onSaved={close} onCancel={() => close(false)} />
      ) : (
        <div className={styles.line}>
          <p className="t-body">{usageCopy.thresholds(thresholds.startDays, thresholds.idleDays)}</p>
          <span ref={editButton}>
            <Button
              variant="ghost"
              aria-label={usageCopy.editLabel}
              aria-expanded={false}
              data-testid="usage-thresholds-edit"
              onClick={() => {
                setSaved(false);
                setOpen(true);
              }}
            >
              {usageCopy.edit}
            </Button>
          </span>
        </div>
      )}
      {saved ? (
        <p className="t-meta" role="status" data-testid="usage-thresholds-saved">
          {copy.saved}
        </p>
      ) : null}
    </div>
  );
}

interface ThresholdsFormProps {
  readonly thresholds: Thresholds;
  readonly onSaved: (reranked: boolean) => void;
  readonly onCancel: () => void;
}

function ThresholdsForm({ thresholds, onSaved, onCancel }: ThresholdsFormProps) {
  const save = useSaveThresholds();
  const [start, setStart] = useState(String(thresholds.startDays));
  const [idle, setIdle] = useState(String(thresholds.idleDays));
  const [invalid, setInvalid] = useState({ start: false, idle: false });
  const startRef = useRef<HTMLInputElement>(null);
  const idleRef = useRef<HTMLInputElement>(null);
  useEffect(() => startRef.current?.focus(), []);
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    const startDays = parseThreshold(start, THRESHOLD_LIMITS.startDays);
    const idleDays = parseThreshold(idle, THRESHOLD_LIMITS.idleDays);
    setInvalid({ start: startDays === null, idle: idleDays === null });
    save.reset();
    if (startDays === null) return startRef.current?.focus();
    if (idleDays === null) return idleRef.current?.focus();
    save.mutate({ startDays, idleDays }, { onSuccess: ({ reranked }) => onSaved(reranked) });
  };
  return (
    <form className={styles.form} data-testid="usage-thresholds-form" noValidate onSubmit={submit}>
      <fieldset className={styles.fields} disabled={save.isPending}>
        <Field text={copy.start} limits={THRESHOLD_LIMITS.startDays} inputRef={startRef} value={start} onChange={setStart} invalid={invalid.start} testId="usage-start-days" errorTestId="usage-start-error" />
        <Field text={copy.idle} limits={THRESHOLD_LIMITS.idleDays} inputRef={idleRef} value={idle} onChange={setIdle} invalid={invalid.idle} testId="usage-idle-days" errorTestId="usage-idle-error" />
        <p className={`${styles.muted} t-meta`}>{copy.note}</p>
        {save.isError ? (
          <p className={`${styles.error} t-meta`} role="alert" data-testid="usage-thresholds-error">
            {copy.failed}
          </p>
        ) : null}
        <div className={styles.actions}>
          <Button variant="primary" type="submit" data-testid="usage-thresholds-save">
            {save.isPending ? copy.saving : copy.save}
          </Button>
          <Button data-testid="usage-thresholds-cancel" onClick={onCancel}>
            {copy.cancel}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}

interface FieldProps {
  readonly text: { readonly label: string; readonly before: string; readonly after: string };
  readonly limits: { readonly min: number; readonly max: number };
  readonly inputRef: Ref<HTMLInputElement>;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly invalid: boolean;
  readonly testId: string;
  readonly errorTestId: string;
}

function Field({ text, limits, inputRef, value, onChange, invalid, testId, errorTestId }: FieldProps) {
  const id = useId();
  return (
    <div className={styles.field}>
      <label className="t-label" htmlFor={id}>
        {text.label}
      </label>
      <p className={`${styles.sentence} t-body`}>
        {text.before}
        <input id={id} ref={inputRef} type="text" inputMode="numeric" className={styles.number} data-testid={testId} value={value} aria-invalid={invalid} aria-describedby={`${id}-help`} onChange={(e) => onChange(e.target.value)} />
        {text.after}
      </p>
      {invalid ? (
        <p id={`${id}-help`} className={`${styles.error} t-meta`} role="alert" data-testid={errorTestId}>
          {copy.error(limits.min, limits.max)}
        </p>
      ) : (
        <p id={`${id}-help`} className={`${styles.muted} t-meta`}>
          {copy.hint(limits.min, limits.max)}
        </p>
      )}
    </div>
  );
}
