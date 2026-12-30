import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { IconCheck, IconWarn } from "../../../../shared/ui/Icons.tsx";
import styles from "./AutoLog.module.css";
import { autoLogResultQueryKey, fetchAutoLogResult } from "./day-result-api.ts";
import { resultText } from "./result-text.ts";

interface DayAutoLogProps {
  readonly date: string;
  /** Vừa có lần chạy mới khi trang đang mở: đọc lại dữ liệu của ngày. */
  readonly onRun: () => void;
}

/** Kết quả lần tự log của ngày đang xem (206 D-7); còn cả sau khi đóng banner. Đọc lỗi hay chưa chạy thì không có gì. */
export function DayAutoLog({ date, onRun }: DayAutoLogProps) {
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
  const ok = data.loggedLines > 0 && data.leftLines === 0 && data.uncertainLines === 0 && data.checkLines === 0;
  return (
    <div className={`${styles.run} ${ok ? styles.ran : ""} t-body`} data-testid="worklog-day-auto-log" data-outcome={data.outcome}>
      {ok ? <IconCheck /> : <IconWarn />}
      <span>{resultText(data, data.checks)}</span>
    </div>
  );
}
