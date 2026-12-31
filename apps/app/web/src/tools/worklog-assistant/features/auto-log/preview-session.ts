import type { AutoLogCheck, AutoLogPreviewDto } from "./api.ts";

/**
 * Thứ tự gọi `GET /auto-log/preview` của một ngày (205 "Điều web phải lo"). Thuần (nhận hàm `fetch`):
 * - mở bảng: không `check`, để có câu ngay;
 * - title và worklog của ngày đọc xong (`setSettled`), nháp lưu xong, giữ hay bỏ giữ: `missing` (không tốn thêm lượt đọc Jira);
 * - có tín hiệu lịch đổi: không `check`; "Kiểm lại": `fresh`.
 * Lần gọi mới huỷ lần đang chờ, mang theo mức kiểm cao hơn của hai lần, và chỉ câu trả lời của lần mới nhất được nhận.
 */

export interface PreviewSnapshot {
  readonly preview: AutoLogPreviewDto | null;
  /** Mức kiểm của lần gọi đã cho `preview`. */
  readonly check: AutoLogCheck;
  /** Mức kiểm của lần đang chờ. */
  readonly pending: AutoLogCheck | null;
  /** Lần gọi mới nhất không đọc được. */
  readonly failed: boolean;
}

export const NO_PREVIEW: PreviewSnapshot = { preview: null, check: "none", pending: null, failed: false };

const RANK: Readonly<Record<AutoLogCheck, number>> = { none: 0, missing: 1, fresh: 2 };

export function createPreviewSession(fetchPreview: (date: string, check: AutoLogCheck, signal: AbortSignal) => Promise<AutoLogPreviewDto | null>) {
  let snapshot = NO_PREVIEW;
  let date: string | null = null;
  let version: number | null = null;
  let settled = false;
  let seq = 0;
  let abort: AbortController | null = null;
  const listeners = new Set<() => void>();
  const publish = (patch: Partial<PreviewSnapshot>) => {
    snapshot = { ...snapshot, ...patch };
    for (const l of listeners) l();
  };

  const call = async (level: AutoLogCheck): Promise<void> => {
    if (date === null) return;
    const check = snapshot.pending !== null && RANK[snapshot.pending] > RANK[level] ? snapshot.pending : level;
    abort?.abort();
    abort = new AbortController();
    const mine = ++seq;
    publish({ pending: check, failed: false });
    const preview = await fetchPreview(date, check, abort.signal);
    if (mine !== seq) return;
    if (preview === null) return publish({ pending: null, failed: true });
    publish({ preview, check, pending: null });
    // Lần không `check` chưa có gì để tính: đọc phần còn thiếu một lần.
    if (check === "none" && preview.state === "unchecked" && settled) await call("missing");
  };

  const reset = () => {
    abort?.abort();
    abort = null;
    seq += 1;
    date = null;
    version = null;
    settled = false;
    publish(NO_PREVIEW);
  };

  return {
    get: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    open(next: string) {
      reset();
      date = next;
      void call("none");
    },
    close: reset,
    /** Title ticket và worklog của ngày đã đọc xong (hoặc lỗi). */
    setSettled(next: boolean) {
      if (next === settled) return;
      settled = next;
      if (next) void call("missing");
    },
    /** Phiên bản nháp đang hiện: đổi = vừa lưu xong. */
    draft(next: number) {
      const before = version;
      version = next;
      if (before !== null && before !== next && settled) void call("missing");
    },
    /** Giữ, bỏ giữ: phiên bản không đổi nhưng kết quả đổi. */
    changed: () => void call("missing"),
    /** Lịch, kết nối hay kết quả đổi (tín hiệu từ server). */
    signal: () => void call("none"),
    recheck: () => void call("fresh"),
    retry: () => void call(settled ? "missing" : "none"),
  };
}

export type PreviewSession = ReturnType<typeof createPreviewSession>;
