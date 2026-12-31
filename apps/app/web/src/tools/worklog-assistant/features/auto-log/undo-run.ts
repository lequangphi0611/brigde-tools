import type { QueryClient } from "@tanstack/react-query";
import { fetchAutoLogResult } from "./day-result-api.ts";
import { mayHaveChanged, parseUndo, runKeyOf, targetOf, type UndoOutcome, type UndoTarget } from "./undo-logic.ts";
import type { AutoLogResultDto } from "../../shared/auto-log-result.ts";
import { takeUndoRequest } from "./undo-request.ts";

/**
 * Lời gọi hoàn tác (207) và việc làm mới sau đó, ngoài component: rời trang giữa chừng thì server vẫn làm tiếp và màn vẫn được làm mới.
 * Không tự gọi lại.
 */
export async function postUndo(id: number): Promise<UndoOutcome> {
  try {
    const res = await fetch("/api/worklog-assistant/auto-log/results/undo", {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ id }),
    });
    return parseUndo(res.status, await res.json().catch(() => null));
  } catch {
    return { kind: "lost" };
  }
}

const finished = new Set<() => void>();

/** Trang đang mở đăng ký để đọc lại worklog của ngày (query tắt nên `invalidateQueries` bỏ qua). */
export function onUndoFinished(listener: () => void): () => void {
  finished.add(listener);
  return () => void finished.delete(listener);
}

/** Nháp mọi ngày, kết quả ngày, lịch, lời nhắc và banner đều nằm dưới key của tool. */
export function refreshAfterUndo(client: Pick<QueryClient, "invalidateQueries">, changed: boolean): void {
  void client.invalidateQueries({ queryKey: ["worklog-assistant"] });
  if (changed) for (const l of finished) l();
}

const running = new Map<number, Promise<UndoOutcome>>();

/** Lần hoàn tác của kết quả đó đang chạy (rời trang rồi quay lại): hộp vào thẳng "đang chạy". */
export const runningUndo = (id: number): Promise<UndoOutcome> | undefined => running.get(id);

/** Kết quả sau lần hoàn tác gần nhất mà tab này nhận được. */
let answered = "";

/** Kết quả ngày đang đúng như app vừa trả lời tab này: trang đã đọc lại lúc nhận trả lời, không đọc thêm. */
export const ownUndo = (result: AutoLogResultDto | null): boolean => runKeyOf(result) === answered;

/** Đang chạy thì nhận lại đúng lời gọi đó: bấm hai lần hay mở lại hộp vẫn chỉ một `POST`. */
export function runUndo(client: Pick<QueryClient, "invalidateQueries">, id: number): Promise<UndoOutcome> {
  const current = running.get(id);
  if (current !== undefined) return current;
  const call = postUndo(id)
    .then((outcome) => {
      if (outcome.kind === "done" && outcome.response.result !== null) answered = runKeyOf(outcome.response.result);
      refreshAfterUndo(client, mayHaveChanged(outcome));
      return outcome;
    })
    .finally(() => running.delete(id));
  running.set(id, call);
  return call;
}

/**
 * Kết quả đọc **sau** yêu cầu mở hộp, đúng một lần cho mỗi yêu cầu (cache từ trước giờ hẹn hay lỗi cũ không được nuốt yêu cầu). Đọc xong,
 * kể cả lỗi, thì lấy yêu cầu đi; `signal` bị huỷ (đổi ngày) thì không lấy. `null` = không mở hộp.
 */
export async function readUndoTarget(date: string, signal: AbortSignal, read: typeof fetchAutoLogResult = fetchAutoLogResult): Promise<UndoTarget | null> {
  const result = await read(date, signal).catch(() => "failed" as const);
  if (signal.aborted || !takeUndoRequest(date)) return null;
  // Bấm mà không có gì xảy ra thì tệ hơn một câu lỗi.
  if (result === "failed") return { resultId: 0, date, loggedLines: 0, undoneLines: 0, openLines: 0, rest: false, failed: true };
  return result?.undo?.available === true ? targetOf(result) : null;
}
