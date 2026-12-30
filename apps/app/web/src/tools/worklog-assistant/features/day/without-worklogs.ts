import type { DayRead } from "./api.ts";

/** Bỏ các worklog đã chuyển khỏi bản đọc đang hiện và trừ tổng (204). Bản đọc lỗi hay vắng thì giữ nguyên. */
export function withoutWorklogs(read: DayRead | undefined, ids: readonly string[]): DayRead | undefined {
  if (read?.kind !== "ok") return read;
  const gone = new Set(ids);
  const removed = read.day.worklogs.filter((w) => gone.has(w.id));
  if (removed.length === 0) return read;
  return {
    kind: "ok",
    day: {
      ...read.day,
      worklogs: read.day.worklogs.filter((w) => !gone.has(w.id)),
      totalSeconds: read.day.totalSeconds - removed.reduce((s, w) => s + w.timeSpentSeconds, 0),
    },
  };
}
