import { useEffect, useId, useRef, useState } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconClock, IconRetry } from "../../../../shared/ui/Icons.tsx";
import { Notice } from "../../../../shared/ui/Notice.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import { addDays, dayLabel } from "../day/index.ts";
import { copy } from "./chat-copy.ts";
import styles from "./MoveDayPanel.module.css";
import { allState, jiraNoteView, moveAsk, pickedDateView, relativeDayOf, targetLabel, type MoveNoticeView, type RelativeDay } from "./move-day-logic.ts";

export interface MoveLineView {
  readonly entryId: number;
  readonly ticket: string;
  readonly duration: string;
  readonly description: string;
  readonly guessed: boolean;
  /** Các ngày mà dòng có thể đã có worklog trên Jira (AC-10); rỗng = không nhắc. */
  readonly jiraDates: readonly string[];
}

interface MoveDayPanelProps {
  readonly from: string;
  readonly today: string;
  readonly lines: readonly MoveLineView[];
  /** Dòng tick sẵn khi mở: cả ngày, hoặc một dòng. */
  readonly initialIds: readonly number[];
  readonly pending: boolean;
  /** Bảng, sau khi mất trả lời: khoá chuyển tới khi tải lại nháp. */
  readonly locked?: boolean;
  readonly notice: MoveNoticeView | null;
  readonly backLabel: string;
  readonly onMove: (toDate: string, entryIds: readonly number[]) => void;
  readonly onBack: () => void;
  readonly onReload?: () => void;
}

const t = copy.move;
const DAYS: readonly RelativeDay[] = ["yesterday", "today"];
const targetDate = (day: RelativeDay, today: string): string => (day === "today" ? today : addDays(today, -1));

/**
 * Màn "Chuyển sang ngày khác" (203): thân và chân, tiêu đề do hộp chứa nó vẽ. Trong hộp log nó thay thân và chân hộp; ở bảng nháp nằm
 * trong `Dialog`.
 */
export function MoveDayPanel({ from, today, lines, initialIds, pending, locked = false, notice, backLabel, onMove, onBack, onReload }: MoveDayPanelProps) {
  const dateId = useId();
  const dateNoteId = useId();
  const [ticked, setTicked] = useState<ReadonlySet<number>>(() => new Set(initialIds));
  const [value, setValue] = useState("");
  const allRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  // Câu từ chối nằm đầu vùng cuộn: danh sách đã cuộn thì đưa về đầu.
  useEffect(() => {
    if (notice !== null && bodyRef.current !== null) bodyRef.current.scrollTop = 0;
  }, [notice]);

  const selected = lines.filter((l) => ticked.has(l.entryId)).map((l) => l.entryId);
  const all = allState(selected.length, lines.length);
  useEffect(() => {
    if (allRef.current !== null) allRef.current.indeterminate = all.indeterminate;
  }, [all.indeterminate, all.checked]);

  const relative = relativeDayOf(from, today);
  const picked = pickedDateView(value, from, today);
  const blocked = pending || locked || selected.length === 0;
  const jira = jiraNoteView(lines, new Set(selected));
  const targets = DAYS.filter((d) => d !== relative);
  const move = (to: string) => {
    if (!blocked) onMove(to, selected);
  };
  const toggle = (id: number, on: boolean) =>
    setTicked((s) => {
      const next = new Set(s);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });

  return (
    <>
      <div className={lines.length >= 4 ? `${styles.body} ${styles.long}` : styles.body} ref={bodyRef}>
        <div role="alert" className={styles.alert}>
          {notice !== null ? (
            <Notice
              variant={notice.variant}
              flush
              testId="worklog-move-notice"
              data-error={notice.error}
              title={notice.title}
              {...(locked && onReload !== undefined
                ? {
                    actions: (
                      <Button variant="secondary" data-testid="worklog-move-reload" onClick={onReload}>
                        <IconRetry />
                        {t.reload}
                      </Button>
                    ),
                  }
                : {})}
            >
              <p>{notice.body}</p>
            </Notice>
          ) : null}
        </div>

        <p className={`${styles.from} t-body`}>
          <span className={styles.muted}>{t.at}</span>
          <span className="t-body-strong">{dayLabel(from)}</span>
          {relative !== null ? (
            <StatusBadge tone="accent" data-testid="worklog-move-from-relative">
              {t.relative[relative]}
            </StatusBadge>
          ) : null}
        </p>

        <div className={styles.lines} role="group" aria-label={copy.logBatch.linesLabel(dayLabel(from))}>
          <label className={`${styles.check} ${styles.checkAll} t-body-strong`} data-testid="worklog-move-all">
            <input ref={allRef} type="checkbox" checked={all.checked} disabled={pending || lines.length === 0} onChange={() => setTicked(new Set(all.checked ? [] : lines.map((l) => l.entryId)))} />
            <span>{t.all}</span>
          </label>
          <ul className={styles.list}>
            {lines.map((l) => (
              <li key={l.entryId} className={styles.item} data-testid="worklog-move-line" data-entry-id={String(l.entryId)}>
                <label className={styles.check}>
                  <input type="checkbox" checked={ticked.has(l.entryId)} disabled={pending} onChange={(e) => toggle(l.entryId, e.target.checked)} />
                  <span className={styles.row}>
                    <span className={styles.mono}>{l.ticket}</span>
                    <span className={styles.num}>{l.duration}</span>
                    <span className={styles.description}>{l.description}</span>
                  </span>
                </label>
                {l.guessed ? (
                  <span className={styles.guessed}>
                    <StatusBadge tone="neutral" data-testid="worklog-move-line-guessed">
                      {t.guessed}
                    </StatusBadge>
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </div>

      </div>

      <div className={styles.foot}>
        {jira !== null ? (
          <Notice variant="warning" role="note" flush testId="worklog-move-jira-note" title={jira.title}>
            <p>{jira.body}</p>
          </Notice>
        ) : null}
        <p className={`${styles.ask} t-body-strong`} data-testid="worklog-move-ask" data-count={String(selected.length)}>
          {moveAsk(selected.length, lines.length)}
        </p>
        <div className={styles.targets}>
          {targets.map((d, i) => (
            <Button key={d} variant={value === "" && i === 0 ? "primary" : "secondary"} data-testid={`worklog-move-to-${d}`} disabled={blocked} onClick={() => move(targetDate(d, today))}>
              {targetLabel(d, today)}
            </Button>
          ))}
          <div className={styles.other}>
            <label className="t-label" htmlFor={dateId}>
              {t.otherDay}
            </label>
            <input
              id={dateId}
              className={styles.date}
              type="date"
              data-testid="worklog-move-date"
              min={picked.min}
              max={today}
              value={value}
              disabled={pending}
              aria-describedby={dateNoteId}
              {...(picked.kind === "error" ? { "aria-invalid": true } : {})}
              onChange={(e) => setValue(e.target.value)}
            />
            <Button
              variant={picked.kind === "ok" ? "primary" : "secondary"}
              data-testid="worklog-move-confirm"
              disabled={blocked || picked.kind !== "ok"}
              onClick={() => picked.kind === "ok" && move(picked.date)}
            >
              {t.confirm}
            </Button>
          </div>
        </div>
        <p
          id={dateNoteId}
          className={`${picked.kind === "error" ? styles.failed : styles.muted} ${styles.note} t-meta`}
          data-testid={picked.kind === "error" ? "worklog-move-date-error" : picked.kind === "ok" ? "worklog-move-date-picked" : undefined}
        >
          {picked.text}
        </p>
        {pending ? (
          <p className={`${styles.waiting} t-meta`} role="status">
            <IconClock />
            <span>{t.moving}</span>
          </p>
        ) : null}
        <div className={styles.back}>
          <Button variant="secondary" data-testid="worklog-move-back" disabled={pending} onClick={onBack}>
            {backLabel}
          </Button>
        </div>
      </div>
    </>
  );
}
