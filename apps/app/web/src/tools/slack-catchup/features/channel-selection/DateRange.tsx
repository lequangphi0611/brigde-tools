import { useId, type RefObject } from "react";
import { copy } from "./channel-selection-copy.ts";
import { rangeLine, startOfRange, type ProblemView } from "./channel-selection-logic.ts";
import { selectionStore } from "./selection-store.ts";
import styles from "./ChannelSelection.module.css";

interface DateRangeProps {
  readonly from: string;
  readonly to: string;
  readonly today: string;
  /** Số ngày tối đa của một memo: mốc dài hơn thì không hiện. */
  readonly maxDays: number;
  readonly error: Extract<ProblemView, { place: "range" }> | null;
  readonly fromRef: RefObject<HTMLInputElement>;
  readonly toRef: RefObject<HTMLInputElement>;
}

/** Hai ô ngày. Trình duyệt không chặn thay server (không form, không `required`); server quyết ngày đúng hay sai. */
export function DateRange({ from, to, today, maxDays, error, fromRef, toRef }: DateRangeProps) {
  const id = useId();
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const describedBy = error === null ? hintId : `${hintId} ${errorId}`;
  const summary = error === null ? rangeLine(from, to) : null;
  const field = (key: "from" | "to", value: string, ref: RefObject<HTMLInputElement>) => (
    <div className={styles.date}>
      <label htmlFor={`${id}-${key}`} className="t-label">{copy[key]}</label>
      <input
        id={`${id}-${key}`}
        ref={ref}
        type="date"
        max={today}
        value={value}
        onChange={(e) => (key === "from" ? selectionStore.setFrom : selectionStore.setTo)(e.target.value)}
        className={`${styles.input} ${error?.invalid[key] === true ? styles.inputInvalid : ""} t-ui`}
        aria-invalid={error?.invalid[key] === true ? "true" : undefined}
        aria-describedby={describedBy}
        data-testid={`catchup-range-${key}`}
      />
    </div>
  );

  return (
    <fieldset className={styles.range} data-testid="catchup-range">
      <legend className="t-body-strong">{copy.rangeTitle}</legend>
      <div className={styles.dates}>
        {field("from", from, fromRef)}
        {field("to", to, toRef)}
      </div>
      <div className={styles.quick} role="group" aria-label={copy.quickTitle}>
        {copy.quick.map(({ days, label }) => {
          const start = startOfRange(to === "" ? today : to, days);
          return days > maxDays || start === null ? null : (
            <button
              key={days}
              type="button"
              className={`${styles.quickItem} t-meta`}
              aria-pressed={from === start && to !== ""}
              onClick={() => {
                if (to === "") selectionStore.setTo(today);
                selectionStore.setFrom(start);
              }}
              data-testid="catchup-range-quick"
              data-days={days}
            >
              {label}
            </button>
          );
        })}
      </div>
      {summary !== null ? <p className="t-meta" data-testid="catchup-range-summary">{summary}</p> : null}
      <p id={hintId} className={`${styles.muted} t-meta`}>{copy.rangeHint}</p>
      {error !== null ? (
        <p id={errorId} role="alert" data-result="" className={`${styles.errorText} t-meta`} data-testid="catchup-range-error" data-error={error.code}>
          {error.message}
        </p>
      ) : null}
    </fieldset>
  );
}
