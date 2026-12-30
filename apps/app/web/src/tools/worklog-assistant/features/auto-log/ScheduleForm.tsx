import { useId } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconButton } from "../../../../shared/ui/IconButton.tsx";
import { IconPlus, IconX } from "../../../../shared/ui/Icons.tsx";
import type { AutoLogWhen } from "./api.ts";
import { copy } from "./auto-log-copy.ts";
import styles from "./AutoLog.module.css";
import { addException, changeException, freeDay, removeException, thresholdOf, toggleDay, type ScheduleForm as Form } from "./schedule-logic.ts";

const WEEK = [1, 2, 3, 4, 5, 6, 7];

interface ScheduleFormProps {
  readonly form: Form;
  readonly onChange: (form: Form) => void;
  /** AC-6. */
  readonly warnings: readonly string[];
}

/** Đặt giờ gọn một câu: "Nháp của … tự log lúc … khi ngày đủ …", cộng giờ riêng theo thứ. */
export function ScheduleForm({ form, onChange, warnings }: ScheduleFormProps) {
  const t = copy.settings;
  const badThreshold = thresholdOf(form.threshold) === null;
  const errorId = useId();
  return (
    <div className={styles.stack} data-testid="worklog-auto-log-form">
      <div className={styles.acts}>
        <span>{t.daysLead}</span>
        <span className={styles.days} role="group" aria-label={t.daysGroup}>
          {WEEK.map((day) => (
            <button
              key={day}
              type="button"
              className={styles.day}
              aria-pressed={form.selected.includes(day)}
              aria-label={copy.longDays[day - 1]}
              data-testid="worklog-auto-log-day"
              data-weekday={day}
              onClick={() => onChange(toggleDay(form, day))}
            >
              {copy.shortDays[day - 1]}
            </button>
          ))}
        </span>
      </div>
      <div className={styles.acts}>
        <span>{t.timeLead}</span>
        <input className={styles.input} type="time" aria-label={t.timeLabel} data-testid="worklog-auto-log-time" value={form.time} onChange={(e) => onChange({ ...form, time: e.target.value })} />
        <WhenSelect label={t.whenLabel} testId="worklog-auto-log-when" value={form.when} onChange={(when) => onChange({ ...form, when })} />
        <label className={styles.acts}>
          <span>{t.thresholdLead}</span>
          <input
            className={`${styles.input} ${styles.limit}`}
            type="text"
            aria-label={t.thresholdLabel}
            aria-invalid={badThreshold}
            aria-describedby={badThreshold ? errorId : undefined}
            data-testid="worklog-auto-log-threshold"
            value={form.threshold}
            autoComplete="off"
            onChange={(e) => onChange({ ...form, threshold: e.target.value })}
          />
        </label>
        {badThreshold ? (
          <span id={errorId} className={`${styles.bad} t-meta`} role="alert" data-testid="worklog-auto-log-threshold-error">
            {copy.thresholdError}
          </span>
        ) : null}
      </div>
      {form.exceptions.map((own) => {
        const name = copy.longDays[own.weekday - 1]!;
        return (
          <div key={own.key} className={styles.acts} data-testid="worklog-auto-log-exception" data-weekday={own.weekday}>
            <span>{t.exception}</span>
            <select className={styles.input} aria-label={t.exceptionDay} value={own.weekday} onChange={(e) => onChange(changeException(form, own.weekday, { weekday: Number(e.target.value) }))}>
              {WEEK.filter((d) => d === own.weekday || !form.exceptions.some((e) => e.weekday === d)).map((d) => (
                <option key={d} value={d}>
                  {copy.longDays[d - 1]}
                </option>
              ))}
            </select>
            <input
              className={styles.input}
              type="time"
              aria-label={t.exceptionTime(name)}
              data-testid="worklog-auto-log-exception-time"
              value={own.time}
              onChange={(e) => onChange(changeException(form, own.weekday, { time: e.target.value }))}
            />
            <WhenSelect label={t.exceptionWhen(name)} testId="worklog-auto-log-exception-when" value={own.when} onChange={(when) => onChange(changeException(form, own.weekday, { when }))} />
            <IconButton label={t.exceptionRemove(name)} data-testid="worklog-auto-log-exception-remove" onClick={() => onChange(removeException(form, own.weekday))}>
              <IconX />
            </IconButton>
          </div>
        );
      })}
      {warnings.length > 0 ? (
        <p className={`${styles.warn} t-meta`} role="status" data-testid="worklog-auto-log-before-reminder">
          {warnings.join(" ")}
        </p>
      ) : null}
      <div>
        <Button variant="ghost" flush="start" data-testid="worklog-auto-log-exception-add" disabled={freeDay(form) === undefined} onClick={() => onChange(addException(form))}>
          <IconPlus />
          {t.exceptionAdd}
        </Button>
      </div>
    </div>
  );
}

function WhenSelect({ label, testId, value, onChange }: { readonly label: string; readonly testId: string; readonly value: AutoLogWhen; readonly onChange: (when: AutoLogWhen) => void }) {
  return (
    <select className={styles.input} aria-label={label} data-testid={testId} value={value} onChange={(e) => onChange(e.target.value as AutoLogWhen)}>
      <option value="next_workday">{copy.when.next_workday}</option>
      <option value="same_day">{copy.when.same_day}</option>
    </select>
  );
}
