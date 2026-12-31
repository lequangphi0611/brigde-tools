import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { Button } from "../../../../shared/ui/Button.tsx";
import { IconCheck, IconClock, IconUndo, IconWarn } from "../../../../shared/ui/Icons.tsx";
import styles from "./AutoLog.module.css";
import { autoLogResultQueryKey, fetchAutoLogResult } from "./day-result-api.ts";
import { isUndone, resultText, resultTone } from "./result-text.ts";
import { undoCopy } from "./undo-copy.ts";
import { runChange, runKeyOf, targetOf } from "./undo-logic.ts";
import { requestUndo } from "./undo-request.ts";
import { ownUndo } from "./undo-run.ts";

interface DayAutoLogProps {
  readonly date: string;
  /** Kết quả đổi khi trang đang mở (lần chạy mới, hay vừa hoàn tác): đọc lại dữ liệu của ngày. */
  readonly onRun: () => void;
  /** Ngày không còn dòng nháp nào. */
  readonly draftEmpty: boolean;
  /** Ngày đã đọc được và chưa có worklog nào. */
  readonly noWorklogs?: boolean | undefined;
}

/** Kết quả lần tự log của ngày đang xem (206 D-7); còn cả sau khi đóng banner. Đọc lỗi hay chưa chạy thì không có gì. */
export function DayAutoLog({ date, onRun, draftEmpty, noWorklogs }: DayAutoLogProps) {
  const { data } = useQuery({ queryKey: autoLogResultQueryKey(date), queryFn: ({ signal }) => fetchAutoLogResult(date, signal), retry: false });
  const seen = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (data === undefined) return;
    const change = runChange(seen.current, data);
    seen.current = runKeyOf(data);
    // Vừa hoàn tác ở chính tab này thì trang đã đọc lại lúc nhận trả lời.
    if (change === "run" || (change === "undo" && !ownUndo(data))) onRun();
  }, [data, onRun]);
  if (!data) return null;
  const tone = resultTone(data, draftEmpty, noWorklogs);
  const Icon = tone === "ok" ? IconCheck : tone === "warn" ? IconWarn : isUndone(data) ? IconUndo : IconClock;
  return (
    <div className={`${styles.run} ${tone === "ok" ? styles.ran : tone === "neutral" ? styles.calm : ""} t-body`} data-testid="worklog-day-auto-log" data-outcome={data.outcome} role="status" tabIndex={-1}>
      <Icon />
      <span>{resultText(data, data.checks)}</span>
      {data.undo?.available === true ? (
        <Button variant="ghost" size="compact" data-testid="worklog-day-auto-log-undo" onClick={() => requestUndo(date)}>
          {targetOf(data).rest ? undoCopy.again : undoCopy.undo}
        </Button>
      ) : null}
    </div>
  );
}
