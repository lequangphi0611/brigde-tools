import { useId } from "react";
import { IconCheck } from "../../../../shared/ui/Icons.tsx";
import { addDays, shortDate, type RelativeDay } from "./day-logic.ts";
import { moveCopy as t } from "./move-copy.ts";
import type { PickedDay, TargetView } from "./move-logic.ts";
import styles from "../../shared/LineDialog.module.css";

export type DayChoice = RelativeDay | "other";

interface MoveChooseProps {
  /** Ngày đang có: không có nút cho chính ngày này. */
  readonly from: string;
  readonly today: string;
  readonly choice: DayChoice | null;
  readonly value: string;
  readonly picked: PickedDay;
  /** `null` = chưa có ngày gửi được. */
  readonly target: TargetView | null;
  readonly onChoose: (choice: DayChoice) => void;
  readonly onValue: (value: string) => void;
}

/** Cụm chọn ngày: mọi lựa chọn là nút cùng dáng trên một hàng; ô ngày chỉ hiện dưới "Ngày khác"; dưới cùng là khối ngày đích. */
export function MoveChoose({ from, today, choice, value, picked, target, onChoose, onValue }: MoveChooseProps) {
  const askId = useId();
  const otherId = useId();
  const noteId = useId();
  const days: ReadonlyArray<{ readonly id: DayChoice; readonly name: string; readonly sub: string }> = [
    ...(["yesterday", "today"] as const)
      .map((id) => ({ id, date: id === "today" ? today : addDays(today, -1) }))
      .filter((d) => d.date !== from)
      .map((d) => ({ id: d.id, name: t.relative[d.id], sub: shortDate(d.date) })),
    { id: "other", name: t.other, sub: t.pick },
  ];
  return (
    <div className={styles.pick} role="group" aria-labelledby={askId}>
      <p className="t-body-strong" id={askId}>
        {t.ask}
      </p>
      <div className={styles.opts}>
        {days.map((d) => (
          <button
            key={d.id}
            type="button"
            className={styles.opt}
            aria-pressed={choice === d.id}
            {...(d.id === "other" && choice === "other" ? { "aria-controls": otherId } : {})}
            data-testid={`worklog-day-move-to-${d.id}`}
            onClick={() => onChoose(d.id)}
          >
            <span className={styles.optName}>
              {choice === d.id ? <IconCheck /> : null}
              {d.name}
            </span>
            <span className={styles.optSub}>{d.sub}</span>
          </button>
        ))}
      </div>
      {choice === "other" ? (
        <div className={styles.dateRow} id={otherId}>
          <input
            className={styles.date}
            type="date"
            aria-label={t.other}
            aria-describedby={noteId}
            {...(picked.error !== null ? { "aria-invalid": true } : {})}
            min={picked.min}
            max={today}
            value={value}
            data-testid="worklog-day-move-date"
            onChange={(e) => onValue(e.target.value)}
          />
          {picked.error === null ? (
            <p className={`${styles.muted} t-meta`} id={noteId}>
              {picked.hint}
            </p>
          ) : (
            <p className={`${styles.bad} t-meta`} id={noteId} role="alert" data-testid="worklog-day-move-date-error">
              {picked.error}
            </p>
          )}
        </div>
      ) : null}
      {target !== null ? (
        <div className={`${styles.target} t-body`} role="status" data-testid="worklog-day-move-target" data-same={target.kind === "ok" && target.same !== null}>
          {target.kind === "ok" ? (
            <>
              {target.same !== null ? (
                <p className={`${styles.sameTitle} t-body-strong`} data-testid="worklog-day-move-same">
                  {target.same}
                </p>
              ) : null}
              <p>
                {target.text} <strong>{target.total}</strong>.
              </p>
            </>
          ) : (
            <p>{target.text}</p>
          )}
        </div>
      ) : null}
    </div>
  );
}
