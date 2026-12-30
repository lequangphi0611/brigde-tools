import { useNavigate } from "@tanstack/react-router";
import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { Dialog } from "../../../../shared/ui/Dialog.tsx";
import { IconClock } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import type { MyWorklogDto } from "./api.ts";
import { addDays, dayLabel, formatWorklogDuration, relativeDayOf } from "./day-logic.ts";
import { moveCopy as t } from "./move-copy.ts";
import {
  dayPhrase,
  hasOldCopy,
  leftoverOf,
  mainAction,
  movedSummary,
  pickedMoveDay,
  resultTitle,
  stopView,
  targetCheck,
  weekdayDate,
  type Leftover,
  type MoveBatch,
} from "./move-logic.ts";
import { MoveChoose, type DayChoice } from "./MoveChoose.tsx";
import { MoveLines } from "./MoveLines.tsx";
import { useMoveLogged, useTargetDay } from "./use-move-logged.ts";
import styles from "../../shared/LineDialog.module.css";

export interface MovedNote {
  readonly ids: readonly string[];
  readonly seconds: number;
  readonly to: string;
  readonly today: string;
  /** "hôm qua, 28/12". */
  readonly label: string;
  /** Dòng chưa xong lúc đóng hộp. */
  readonly left: Leftover;
}

export interface MoveLoggedDialogProps {
  /** Bản chụp các dòng đã chọn, theo thứ tự của bảng. */
  readonly worklogs: readonly MyWorklogDto[];
  readonly from: string;
  readonly today: string;
  readonly onMovedIds: (movedIds: readonly string[]) => void;
  readonly onSettled: () => void;
  /** `note` = `null` khi không worklog nào chuyển. `left`: đang đi sang trang khác, đừng trả focus. */
  readonly onClose: (note: MovedNote | null, left: boolean) => void;
}

const noteOf = (batch: MoveBatch | null): MovedNote | null => {
  if (batch === null) return null;
  const summary = movedSummary(batch);
  return summary.ids.length === 0 ? null : { ...summary, label: dayPhrase(summary.to, summary.today), left: leftoverOf(batch) };
};

/**
 * Hộp "Chuyển ngày worklog trên Jira" (204): một hộp ba trạng thái (chọn ngày, đang chuyển, kết quả theo dòng). Nằm ở mức trang nên trang
 * đọc lại hỏng thì hộp vẫn còn. Đang chuyển, hay đang hiện bản cũ, thì Escape không đóng.
 */
export function MoveLoggedDialog({ worklogs, from, today, onMovedIds, onSettled, onClose }: MoveLoggedDialogProps) {
  const titleId = useId();
  const titleRef = useRef<HTMLHeadingElement>(null);
  const navigate = useNavigate();
  const [choice, setChoice] = useState<DayChoice | null>(null);
  const [value, setValue] = useState("");
  const { batch, phase, sending, rereading, start, retry, reread } = useMoveLogged({ onMovedIds, onSettled, onDone: (done) => onClose(noteOf(done), false) });

  const picked = pickedMoveDay(value, from, today);
  const to = choice === null ? null : choice === "other" ? picked.date : choice === "today" ? today : addDays(today, -1);
  const read = useTargetDay(batch === null ? to : null);
  const check = to === null || batch !== null ? null : targetCheck(worklogs, read, to, today);

  useEffect(() => {
    titleRef.current?.focus();
  }, [phase]);

  const close = () => onClose(noteOf(batch), false);
  const dismissible = phase === "choose" || (phase === "result" && batch !== null && !hasOldCopy(batch));
  const relative = relativeDayOf(from, today);
  const total = formatWorklogDuration(worklogs.reduce((s, w) => s + w.timeSpentSeconds, 0));
  const action = phase === "result" && batch !== null ? mainAction(batch) : null;
  const stop = phase === "result" && batch !== null && batch.stop !== null ? stopView(batch.stop) : null;
  const run =
    batch === null
      ? undefined
      : { lines: batch.lines, from, today, result: phase === "result", onGo: () => onClose(noteOf(batch), true) };

  return (
    <Dialog
      testId="worklog-day-move-dialog"
      labelledBy={titleId}
      initialFocus={['[data-testid="worklog-day-move-title"]']}
      dismissible={dismissible}
      onDismiss={close}
      busy={phase === "moving"}
      wide
      data-state={phase}
    >
      <div className={styles.content}>
        <div className={styles.head}>
          <h2 className={`${styles.title} t-title-section`} id={titleId} ref={titleRef} tabIndex={-1} data-testid="worklog-day-move-title">
            {phase === "result" && batch !== null ? resultTitle(batch) : t.title}
          </h2>
          {phase === "choose" ? (
            <p className={`${styles.from} t-body`} data-testid="worklog-day-move-from">
              <span className={styles.muted}>{t.from(worklogs.length, total)}</span>
              <span className="t-body-strong">{dayLabel(from)}</span>
              {relative !== null ? <StatusBadge tone="accent">{t.relative[relative]}</StatusBadge> : null}
            </p>
          ) : null}
          {stop !== null ? (
            <Notice variant="warning" role="alert" flush testId="worklog-day-move-stopped" title={stop.title}>
              <p>{stop.body}</p>
            </Notice>
          ) : null}
          <MoveLines worklogs={worklogs} {...(check === null ? {} : { hints: check.hints })} {...(run === undefined ? {} : { run })} />
        </div>

        {phase === "choose" ? (
          <MoveChoose from={from} today={today} choice={choice} value={value} picked={picked} target={check?.view ?? null} onChoose={setChoice} onValue={setValue} />
        ) : null}

        <div className={styles.foot}>
          {phase === "choose" ? <p className={`${styles.muted} t-meta`}>{t.keepNote}</p> : null}
          {sending !== null && batch !== null ? (
            <p className={`${styles.waiting} t-meta`} role="status" data-testid="worklog-day-move-progress">
              <IconClock />
              <span>{t.progress(sending.n, sending.of, dayPhrase(batch.to, today))}</span>
            </p>
          ) : null}
          <div className={styles.buttons}>
            {phase === "choose" ? (
              <Button variant="primary" data-testid="worklog-day-move-confirm" disabled={to === null} onClick={() => to !== null && start(worklogs, from, to, today)}>
                {to === null ? t.confirmIdle : t.confirm(worklogs.length, weekdayDate(to, today))}
              </Button>
            ) : null}
            {sending !== null ? (
              <Button variant="primary" data-testid="worklog-day-move-confirm" disabled aria-busy="true">
                {t.sending(sending.n, sending.of)}
              </Button>
            ) : null}
            {action?.kind === "reread" ? (
              <Button variant="primary" data-testid="worklog-day-move-reread" disabled={rereading} {...(rereading ? { "aria-busy": true } : {})} onClick={reread}>
                {rereading ? t.actions.rereading : t.actions.reread}
              </Button>
            ) : null}
            {action?.kind === "retry" ? (
              <Button variant="primary" data-testid="worklog-day-move-retry" onClick={retry}>
                {t.actions.retry(action.count)}
              </Button>
            ) : null}
            {action?.kind === "connect" ? (
              <Button
                variant="primary"
                data-testid="worklog-day-move-connect"
                onClick={() => {
                  onClose(noteOf(batch), true);
                  void navigate({ to: "/worklog-assistant" });
                }}
              >
                {t.actions.connect}
              </Button>
            ) : null}
            {phase !== "moving" ? (
              <Button variant="secondary" data-testid="worklog-day-move-cancel" onClick={close}>
                {phase === "choose" ? t.cancel : t.close}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
    </Dialog>
  );
}
