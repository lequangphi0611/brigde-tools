/**
 * Hộp log mở lại khi Back từ Bộ rule (192 AC-14). Dấu nằm trên **mục lịch sử** của trang soạn hay trang ngày lúc rời đi, nên chỉ quay lại đúng mục đó mới
 * thấy: vào trang bằng menu hay link là mục mới, không mở gì. Chỉ nhớ ngày, không nhớ kết quả: hộp mở lại kiểm từ đầu và chỉ ghi Jira khi
 * người dùng bấm xác nhận.
 */
const FIELD = "worklogLogReopen";

export interface LogDialogRequest {
  /** Ngày gửi cho preview. */
  readonly dates: readonly string[];
  /** Mở từ đâu: để trả focus khi đóng. */
  readonly from: "board" | "chat" | "day";
}

interface HistoryEntry {
  readonly state: unknown;
  replaceState(state: unknown, unused: string): void;
}

const fieldsOf = (state: unknown): Record<string, unknown> => (typeof state === "object" && state !== null ? (state as Record<string, unknown>) : {});

export function readLogReopen(state: unknown): LogDialogRequest | null {
  const { dates, from } = fieldsOf(fieldsOf(state)[FIELD]);
  if (!Array.isArray(dates) || dates.length === 0 || !dates.every((d) => typeof d === "string")) return null;
  return from === "board" || from === "chat" || from === "day" ? { dates, from } : null;
}

export function markLogReopen(history: HistoryEntry, request: LogDialogRequest): void {
  history.replaceState({ ...fieldsOf(history.state), [FIELD]: request }, "");
}

export function takeLogReopen(history: HistoryEntry): void {
  const { [FIELD]: taken, ...rest } = fieldsOf(history.state);
  if (taken !== undefined) history.replaceState(rest, "");
}
