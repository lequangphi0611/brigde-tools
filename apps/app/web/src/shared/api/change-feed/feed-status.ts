import { useSyncExternalStore } from "react";
import type { FeedStatus } from "./types.ts";

let current: FeedStatus = "connecting";
const listeners = new Set<() => void>();

export function setFeedStatus(next: FeedStatus): void {
  if (next === current) return;
  current = next;
  for (const l of listeners) l();
}

export const getFeedStatus = (): FeedStatus => current;

const subscribe = (l: () => void): (() => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** Trạng thái luồng đẩy hiện tại (chưa nối = `connecting`). `usePolledQuery` đọc để chọn chu kỳ poll dự phòng. */
export function useFeedStatus(): FeedStatus {
  return useSyncExternalStore(subscribe, getFeedStatus, getFeedStatus);
}
