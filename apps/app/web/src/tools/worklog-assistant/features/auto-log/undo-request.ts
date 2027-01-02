import { useSyncExternalStore } from "react";
import { onSignIn, onSignOut } from "../../../../shared/api/session-signals.ts";

/**
 * Yêu cầu mở hộp hỏi lại của một ngày (207): từ nút ở trang ngày, hay link "Hoàn tác" ở banner rồi sang trang ngày. Chỉ trong bộ nhớ và lấy
 * đúng một lần, nên tải lại hay Back không mở lại. Nằm trong phần tải đầu (banner).
 */

/** Không tới được trang ngày (bị hỏi lại trước khi rời rồi ở lại) thì yêu cầu hết hạn. */
export const UNDO_REQUEST_MS = 30_000;

let pending: { readonly date: string; readonly at: number } | null = null;
const listeners = new Set<() => void>();

function set(next: typeof pending): void {
  pending = next;
  for (const l of listeners) l();
}

export const requestUndo = (date: string, now: number = Date.now()): void => set({ date, at: now });

/** `true` = có yêu cầu của ngày đó và vừa được lấy đi. */
export function takeUndoRequest(date: string, now: number = Date.now()): boolean {
  if (pending?.date !== date) return false;
  const fresh = now - pending.at <= UNDO_REQUEST_MS;
  set(null);
  return fresh;
}

onSignIn(() => set(null));
onSignOut(() => set(null));

export function useUndoRequest(): string | null {
  return useSyncExternalStore(
    (onChange) => {
      listeners.add(onChange);
      return () => listeners.delete(onChange);
    },
    () => pending?.date ?? null,
  );
}
