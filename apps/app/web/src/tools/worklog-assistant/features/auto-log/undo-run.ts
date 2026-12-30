import type { QueryClient } from "@tanstack/react-query";
import { parseUndo, mayHaveChanged, type UndoOutcome } from "./undo-logic.ts";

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

const running = new Set<number>();

/** `null` = đang chạy rồi (bấm hai lần). */
export async function runUndo(client: Pick<QueryClient, "invalidateQueries">, id: number): Promise<UndoOutcome | null> {
  if (running.has(id)) return null;
  running.add(id);
  try {
    const outcome = await postUndo(id);
    refreshAfterUndo(client, mayHaveChanged(outcome));
    return outcome;
  } finally {
    running.delete(id);
  }
}
