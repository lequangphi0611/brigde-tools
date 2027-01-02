import { useSyncExternalStore } from "react";
import { onSignIn, onSignOut } from "../../../../shared/api/session-signals.ts";

/**
 * Kết quả vừa đóng ở tab này, chờ server nhớ (206 D-6): id → `null` (đang gửi hoặc đã gửi: ẩn, lần đọc cũ về muộn cũng không làm chớp lại)
 * hoặc lúc gửi hỏng (hiện lại từ lần đọc sau đó).
 */
export type HiddenResults = ReadonlyMap<number, number | null>;

export function visibleResults<T extends { readonly id: number }>(results: readonly T[], hidden: HiddenResults, readAt: number): readonly T[] {
  return results.filter((r) => {
    const failedAt = hidden.get(r.id);
    return failedAt === undefined || (failedAt !== null && readAt > failedAt);
  });
}

let hidden: HiddenResults = new Map();
const listeners = new Set<() => void>();

function set(next: HiddenResults): void {
  hidden = next;
  for (const l of listeners) l();
}
const mark = (ids: readonly number[], value: number | null): void => set(new Map([...hidden, ...ids.map((id) => [id, value] as const)]));

onSignIn(() => set(new Map()));
onSignOut(() => set(new Map()));

/** Ẩn ngay rồi gửi. */
export async function dismissResults(ids: readonly number[], send: (ids: readonly number[]) => Promise<boolean>): Promise<boolean> {
  mark(ids, null);
  const ok = await send(ids);
  if (!ok) mark(ids, Date.now());
  return ok;
}

export function useHiddenResults(): HiddenResults {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => hidden,
  );
}
