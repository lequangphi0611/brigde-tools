import { useMutation, useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { fetchWorklogDay, type DayRead, type MyWorklogDto } from "./api.ts";
import { postMove, type MoveBody, type MoveOutcome } from "./move-api.ts";
import { allDone, applyOutcome, applyReread, autoRereads, markMoving, movedSummary, newBatch, nextWaiting, requeue, type MoveBatch } from "./move-logic.ts";

/**
 * Đọc ngày đích để soát trong hộp (204). Mỗi lần là một lần gọi Jira nên query **tắt**, tải khi chọn ngày; khoá theo ngày nên kết quả
 * của ngày chọn trước không đè lên ngày đang chọn. Khoá riêng: không đụng query của trang.
 */
export function useTargetDay(date: string | null): DayRead | undefined {
  const query = useQuery<DayRead>({
    queryKey: ["worklog-assistant", "move-target", date],
    queryFn: ({ signal }) => fetchWorklogDay(date ?? undefined, signal),
    enabled: false,
    gcTime: 0,
    staleTime: 0,
    retry: false,
    networkMode: "always",
  });
  const { refetch } = query;
  useEffect(() => {
    if (date !== null) void refetch();
  }, [refetch, date]);
  return date === null ? undefined : query.data;
}

export type MovePhase = "choose" | "moving" | "result";

interface UseMoveLoggedOptions {
  /** Các worklog đã chuyển: trang bỏ dòng, bỏ chọn và trừ tổng **ngay**, không gọi Jira. */
  readonly onMovedIds: (movedIds: readonly string[]) => void;
  /** Lô đã xong phần gọi Jira: trang đọc lại một lần, làm mới lời nhắc. */
  readonly onSettled: () => void;
  /** Mọi worklog đã chuyển và không có gì phải xem lại: đóng hộp. */
  readonly onDone: (batch: MoveBatch) => void;
}

/**
 * Chạy lô chuyển ngày (204 D-9): gửi **tuần tự**, mỗi lần một worklog, khoá bằng cờ đồng bộ, không bao giờ tự gửi lại. Hộp bị gỡ (rời
 * trang) thì request đang chạy vẫn tới cùng, các worklog sau không được gửi.
 */
export function useMoveLogged({ onMovedIds, onSettled, onDone }: UseMoveLoggedOptions) {
  const [batch, setBatch] = useState<MoveBatch | null>(null);
  const [sending, setSending] = useState<{ readonly n: number; readonly of: number } | null>(null);
  const [rereading, setRereading] = useState(false);
  const busy = useRef(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const mutation = useMutation<MoveOutcome, Error, MoveBody>({
    // Mất mạng thì có kết quả ngay ("chưa rõ"), không giữ lệnh rồi tự gửi khi có mạng lại.
    networkMode: "always",
    retry: false,
    mutationFn: postMove,
  });

  /** Tự đọc (`auto`) là phần cuối của lô: báo trang đúng một lần, kể cả khi không dòng nào chuyển hay hộp đã bị gỡ. */
  const reread = async (current: MoveBatch, by: "auto" | "user") => {
    setRereading(true);
    const [from, to] = await Promise.all([fetchWorklogDay(current.from), fetchWorklogDay(current.to)]);
    const next = applyReread(current, { from, to }, by);
    const moved = movedSummary(next).ids;
    const more = moved.length > movedSummary(current).ids.length;
    if (more) onMovedIds(moved);
    if (by === "auto" || (alive.current && more)) onSettled();
    if (!alive.current) return;
    setBatch(next);
    setRereading(false);
    if (allDone(next)) onDone(next);
  };

  const run = async (start: MoveBatch) => {
    let current = start;
    const of = current.lines.filter((l) => l.state.kind === "waiting").length;
    let n = 0;
    for (let worklog: MyWorklogDto | null = nextWaiting(current); worklog !== null && alive.current; worklog = nextWaiting(current)) {
      const { id, issueKey } = worklog;
      current = markMoving(current, id);
      setBatch(current);
      setSending({ n: ++n, of });
      const outcome = await mutation.mutateAsync({ worklogId: id, issueKey, fromDate: current.from, toDate: current.to });
      current = applyOutcome(current, id, outcome);
    }
    onMovedIds(movedSummary(current).ids);
    // Sắp tự đọc lại thì trang đợi lần đọc đó xong mới đọc lại, để chỉ đọc một lần.
    const rereadNext = alive.current && autoRereads(current);
    if (!rereadNext) onSettled();
    if (!alive.current) return;
    setBatch(current);
    setSending(null);
    if (allDone(current)) onDone(current);
    else if (rereadNext) await reread(current, "auto");
  };

  /** Một việc một lúc: cú bấm thứ hai trong cùng nhịp bị bỏ. */
  const once = async (work: () => Promise<void>) => {
    if (busy.current) return;
    busy.current = true;
    try {
      await work();
    } finally {
      busy.current = false;
    }
  };

  const phase: MovePhase = batch === null ? "choose" : sending !== null ? "moving" : "result";

  return {
    batch,
    phase,
    sending,
    rereading,
    start: (worklogs: readonly MyWorklogDto[], from: string, to: string, today: string) => void once(() => run(newBatch(worklogs, from, to, today))),
    retry: () => {
      if (batch !== null) void once(() => run(requeue(batch)));
    },
    reread: () => {
      if (batch !== null) void once(() => reread(batch, "user"));
    },
  };
}
