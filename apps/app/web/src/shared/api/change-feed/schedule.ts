import type { FeedStatus } from "./types.ts";

/** Chu kỳ poll dự phòng khi luồng đẩy mở (052, D-8). */
export const FALLBACK_POLL_OPEN_MS = 60_000;
/** Chu kỳ poll dự phòng khi luồng không mở. */
export const FALLBACK_POLL_LOST_MS = 30_000;

export function pollIntervalMs(status: FeedStatus): number {
  return status === "open" ? FALLBACK_POLL_OPEN_MS : FALLBACK_POLL_LOST_MS;
}

const BACKOFF_STEPS_MS = [1000, 2000, 4000, 8000, 10_000] as const;
const JITTER = 0.2;

/** Chờ trước lần nối lại thứ `attempt` (0-based): 1, 2, 4, 8, 10, 10… giây, ±20%. `random` trong [0,1). */
export function backoffMs(attempt: number, random: () => number): number {
  const base = BACKOFF_STEPS_MS[Math.min(Math.max(attempt, 0), BACKOFF_STEPS_MS.length - 1)] ?? 10_000;
  return Math.round(base * (1 + (random() * 2 - 1) * JITTER));
}
