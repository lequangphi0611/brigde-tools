import { useSyncExternalStore } from "react";

/**
 * Bảng còn tick hay lệnh sắp xếp đang gửi (196), kể cả khi đã rời trang. Feature `board` (tải sau) báo vào; hook ở menu đọc, nên không
 * phải kéo hàng chờ của bảng vào phần chung.
 */
let busy = false;
const listeners = new Set<() => void>();

export function setBoardBusy(next: boolean): void {
  if (next === busy) return;
  busy = next;
  for (const listener of [...listeners]) listener();
}

export const boardBusy = (): boolean => busy;

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useBoardBusy = (): boolean => useSyncExternalStore(subscribe, boardBusy, boardBusy);
