import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { IconCheck, IconClock, IconWarn } from "../../../../shared/ui/Icons.tsx";
import styles from "./AutoLog.module.css";
import { autoLogResultQueryKey, fetchAutoLogResult } from "./day-result-api.ts";
import { resultText, resultTone } from "./result-text.ts";

interface DayAutoLogProps {
  readonly date: string;
  /** Vừa có lần chạy mới khi trang đang mở: đọc lại dữ liệu của ngày. */
  readonly onRun: () => void;
  /** Ngày không còn dòng nháp nào. */
  readonly draftEmpty: boolean;
  /** Ngày đã đọc được và chưa có worklog nào. */
  readonly noWorklogs?: boolean | undefined;
}

/** Kết quả lần tự log của ngày đang xem (206 D-7); còn cả sau khi đóng banner. Đọc lỗi hay chưa chạy thì không có gì. */
export function DayAutoLog({ date, onRun, draftEmpty, noWorklogs }: DayAutoLogProps) {
  const { data } = useQuery({ queryKey: autoLogResultQueryKey(date), queryFn: ({ signal }) => fetchAutoLogResult(date, signal), retry: false });
  const seen = useRef<number | null | undefined>(undefined);
  useEffect(() => {
    if (data === undefined) return;
    const id = data?.id ?? null;
    const before = seen.current;
    seen.current = id;
    if (before !== undefined && id !== null && id !== before) onRun();
  }, [data, onRun]);
  if (!data) return null;
  const tone = resultTone(data, draftEmpty, noWorklogs);
  const Icon = tone === "ok" ? IconCheck : tone === "warn" ? IconWarn : IconClock;
  return (
    <div className={`${styles.run} ${tone === "ok" ? styles.ran : tone === "neutral" ? styles.calm : ""} t-body`} data-testid="worklog-day-auto-log" data-outcome={data.outcome}>
      <Icon />
      <span>{resultText(data, data.checks)}</span>
    </div>
  );
}
