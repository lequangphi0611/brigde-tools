import { useId, useState, type FormEvent } from "react";
import { formatTime } from "../../../shared/lib/format-time.ts";
import { Button } from "../../../shared/ui/Button.tsx";
import { More } from "../../../shared/ui/More.tsx";
import { StatusBadge } from "../../../shared/ui/StatusBadge.tsx";
import { copy } from "./ai-settings-copy.ts";
import { baseUrlErrorMessage, baseUrlErrorReason, stateTone } from "./ai-settings-logic.ts";
import { AiSettingsCallError, type AiBaseUrlView } from "./api.ts";
import { useSaveBaseUrl } from "./use-ai-settings.ts";
import styles from "./AiSettingsBlock.module.css";

interface BaseUrlBlockProps {
  readonly baseUrl: AiBaseUrlView;
}

/** Khối "Base URL của LiteLLM": trạng thái (dạng che + dấu vân) và ô đặt/thay; ô không bao giờ điền sẵn địa chỉ đã lưu. */
export function BaseUrlBlock({ baseUrl }: BaseUrlBlockProps) {
  const save = useSaveBaseUrl();
  const [value, setValue] = useState("");
  const [error, setError] = useState<{ readonly reason: string; readonly message: string } | null>(null);
  const headingId = useId();
  const inputId = useId();
  const hintId = useId();
  const errorId = useId();

  const submit = (e: FormEvent): void => {
    e.preventDefault();
    if (save.isPending) return;
    save.mutate(value, {
      onSuccess: () => {
        setValue("");
        setError(null);
      },
      onError: (err) => {
        const code = err instanceof AiSettingsCallError ? err.code : "network";
        const reason = err instanceof AiSettingsCallError ? err.reason : undefined;
        setError({ reason: baseUrlErrorReason(code, reason), message: baseUrlErrorMessage(code, reason) });
      },
    });
  };

  const form = (
      <form className={styles.form} noValidate onSubmit={submit} data-testid="ai-base-url-form">
        <div className={styles.field}>
          <label htmlFor={inputId} className="t-label">{copy.baseUrl.inputLabels[baseUrl.state]}</label>
          <input
            id={inputId}
            type="url"
            className={`${styles.input} ${error !== null ? styles.inputInvalid : ""}`}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder={copy.baseUrl.placeholder}
            autoComplete="off"
            spellCheck={false}
            aria-invalid={error !== null ? "true" : undefined}
            aria-describedby={error !== null ? `${hintId} ${errorId}` : hintId}
            data-testid="ai-base-url-input"
          />
          <p id={hintId} className={`${styles.muted} t-meta`}>{copy.baseUrl.hint}</p>
          {error !== null ? (
            <p id={errorId} className={`${styles.error} t-meta`} role="alert" data-testid="ai-base-url-error" data-reason={error.reason}>
              {error.message}
            </p>
          ) : null}
        </div>
        <div className={styles.actions}>
          <Button type="submit" variant="primary" disabled={save.isPending} aria-busy={save.isPending ? "true" : undefined} data-testid="ai-base-url-save">
            {save.isPending ? copy.baseUrl.saving : copy.baseUrl.save}
          </Button>
        </div>
      </form>
  );

  return (
    <section className={styles.block} aria-labelledby={headingId} data-testid="ai-base-url-block">
      <div className={styles.head}>
        <h2 id={headingId} className={`${styles.heading} t-title-section`}>{copy.baseUrl.title}</h2>
        <StatusBadge tone={stateTone(baseUrl.state)} data-testid="ai-base-url-state" data-state={baseUrl.state}>
          {copy.baseUrl.states[baseUrl.state]}
        </StatusBadge>
      </div>
      {baseUrl.state !== "not_set" ? (
        <dl className={styles.facts}>
          <dt className="t-meta">{copy.baseUrl.address}</dt>
          <dd>
            {baseUrl.state === "set" ? (
              <span className={styles.mono} data-testid="ai-base-url-masked">{baseUrl.masked}</span>
            ) : (
              <span className={styles.warn}>{copy.baseUrl.unreadable}</span>
            )}
          </dd>
          {baseUrl.state === "set" ? (
            <>
              <dt className="t-meta">{copy.baseUrl.fingerprint}</dt>
              <dd data-testid="ai-base-url-fingerprint">
                <span className={styles.mono}>{baseUrl.fingerprint}</span>
                <span className={`${styles.muted} t-meta`}>{copy.baseUrl.fingerprintNote}</span>
              </dd>
            </>
          ) : null}
          <dt className="t-meta">{copy.baseUrl.updated}</dt>
          <dd>{formatTime(baseUrl.updatedAt)}</dd>
        </dl>
      ) : null}
      {/* 192: đã đặt rồi thì ô đổi thu lại; lưu lỗi thì tự mở. */}
      {baseUrl.state === "set" ? (
        <More summary={copy.baseUrl.change} testId="ai-base-url-change" open={error !== null}>
          {form}
        </More>
      ) : (
        form
      )}
    </section>
  );
}
