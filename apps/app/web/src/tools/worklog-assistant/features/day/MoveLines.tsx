import { Link } from "@tanstack/react-router";
import { useEffect, useRef } from "react";
import { useCopy } from "../../../../shared/lib/use-copy.ts";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconExternal } from "../../../../shared/ui/Icons.tsx";
import { StatusBadge } from "../../../../shared/ui/StatusBadge.tsx";
import type { MyWorklogDto } from "./api.ts";
import { formatWorklogDuration, shortDate } from "./day-logic.ts";
import { moveCopy as t } from "./move-copy.ts";
import { lineView, type LineHint, type MoveLine, type OldCopyView } from "./move-logic.ts";
import styles from "./MoveLoggedDialog.module.css";

interface MoveLinesProps {
  /** Màn chọn: dòng chưa có trạng thái. */
  readonly worklogs: readonly MyWorklogDto[];
  readonly hints?: ReadonlyMap<string, LineHint>;
  /** Đang chuyển và kết quả. */
  readonly run?: { readonly lines: readonly MoveLine[]; readonly from: string; readonly today: string; readonly result: boolean; readonly onGo: () => void };
}

/** Danh sách worklog của lô, giữ thứ tự của bảng; ở màn kết quả tự cuộn tới dòng đầu tiên không ổn. */
export function MoveLines({ worklogs, hints, run }: MoveLinesProps) {
  const ref = useRef<HTMLUListElement>(null);
  const result = run?.result === true;
  useEffect(() => {
    const list = ref.current;
    if (!result || list === null) return;
    const first = list.querySelector<HTMLElement>('li[data-status]:not([data-status="moved"])');
    if (first !== null) list.scrollTop = first.offsetTop;
  }, [result]);
  return (
    <ul className={run === undefined ? styles.lines : `${styles.lines} ${styles.tall}`} ref={ref} tabIndex={0} aria-label={t.listLabel}>
      {worklogs.map((w) => {
        const line = run?.lines.find((l) => l.worklog.id === w.id);
        const view = line === undefined || run === undefined ? null : lineView(line, run.from, run.today);
        const hint = hints?.get(w.id);
        const text = w.description ?? w.issueSummary ?? "";
        return (
          <li key={w.id} className={styles.line} data-testid="worklog-day-move-line" data-worklog-id={w.id} data-status={line?.state.kind}>
            <span className={styles.key}>{w.issueKey}</span>
            <span className={styles.num}>{formatWorklogDuration(w.timeSpentSeconds)}</span>
            <span className={styles.text} {...(w.description === undefined ? { lang: "ja" } : {})}>
              {text}
            </span>
            {view !== null ? (
              <span className={styles.status}>
                <StatusBadge tone={view.tone} data-testid="worklog-day-move-status">
                  {view.status}
                </StatusBadge>
              </span>
            ) : null}
            {hint !== undefined ? (
              <span className={styles.more} data-testid="worklog-day-move-hint" data-kind={hint.kind}>
                {hint.text}
              </span>
            ) : null}
            {view !== null && view.reason !== null ? (
              <span className={styles.more} data-testid="worklog-day-move-reason">
                {view.reason}{" "}
                {view.jira ? (
                  <a className={styles.link} href={w.issueUrl} target="_blank" rel="noopener noreferrer" data-testid="worklog-day-move-jira">
                    {t.jiraLink(w.issueKey)}
                    <IconExternal />
                  </a>
                ) : null}
                {view.go !== null && run !== undefined ? (
                  <Link
                    to="/worklog-assistant/day"
                    search={view.go === run.today ? {} : { date: view.go }}
                    className={styles.link}
                    data-testid="worklog-day-move-go"
                    onClick={run.onGo}
                  >
                    {t.goLink(shortDate(view.go))}
                  </Link>
                ) : null}
              </span>
            ) : null}
            {view !== null && view.old !== null ? <OldCopy old={view.old} /> : null}
          </li>
        );
      })}
    </ul>
  );
}

/** Bản trước khi chuyển (AC-11): chỉ phần Jira đã đổi, để chép lại vào Jira. */
function OldCopy({ old }: { readonly old: OldCopyView }) {
  const textRef = useRef<HTMLSpanElement>(null);
  const { state, copy } = useCopy(() => textRef.current);
  const { duration, description } = old;
  return (
    <div className={styles.old} data-testid="worklog-day-move-old">
      <strong>{t.old.title}</strong>
      {duration !== null ? <span data-testid="worklog-day-move-old-time">{t.old.time(duration)}</span> : null}
      {description !== null ? (
        description.text === "" ? (
          <span data-testid="worklog-day-move-old-description">{t.old.none}</span>
        ) : (
          <>
            <span className={styles.oldText} data-testid="worklog-day-move-old-description">
              {t.old.description} <span ref={textRef}>{description.text}</span>
            </span>
            {description.truncated ? <span className={styles.muted}>{t.old.truncated}</span> : null}
            <span>
              <Button variant="secondary" data-testid="worklog-day-move-copy" onClick={() => void copy(description.text)}>
                {t.old.copy}
              </Button>
            </span>
            <span className={styles.muted} role="status">
              {state === "copied" ? t.old.copied : state === "fallback" ? t.old.copyFallback : ""}
            </span>
          </>
        )
      ) : null}
    </div>
  );
}
