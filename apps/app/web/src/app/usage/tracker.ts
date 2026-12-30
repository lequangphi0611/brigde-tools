import { isNewOpen, type Screen, type UsageTool } from "./screen.ts";

/** Rời tab từ mức này rồi quay lại thì tính thêm một lượt (220, AC-11). */
export const RETURN_AFTER_MS = 5 * 60_000;

export interface UsageTrackerDeps {
  readonly send: (tool: UsageTool) => void;
  readonly now: () => number;
  /** Tab đang ẩn. */
  readonly isHidden: () => boolean;
}

export interface UsageTracker {
  /** Màn vừa hiện xong; `null` = màn không báo. */
  readonly screen: (next: Screen | null) => void;
  /** Tab ẩn hoặc cửa sổ mất focus. */
  readonly away: () => void;
  /** Tab hiện hoặc cửa sổ được chọn (chỉ gọi khi tab đang hiện). `focused = false`: tab hiện nhưng cửa sổ chưa được chọn. */
  readonly back: (focused: boolean) => void;
}

export function createUsageTracker({ send, now, isHidden }: UsageTrackerDeps): UsageTracker {
  let current: Screen | null = null;
  /** Màn đang mở chưa được báo vì tab ẩn. */
  let owed = false;
  /** Mốc sớm nhất của lần rời đang diễn ra. */
  let leftAt: number | null = null;

  return {
    screen(next) {
      const opened = next !== null && isNewOpen(current, next);
      current = next;
      if (next === null) owed = false;
      else if (opened) {
        if (isHidden()) owed = true;
        else send(next.tool);
      }
    },
    away() {
      leftAt ??= now();
    },
    back(focused) {
      const longAway = leftAt !== null && now() - leftAt >= RETURN_AFTER_MS;
      // Hiện mà chưa được chọn (màn hình phụ) thì vẫn còn đang rời: lần chọn cửa sổ sau này tính từ đây.
      leftAt = focused ? null : now();
      if (current !== null && (owed || longAway)) send(current.tool);
      owed = false;
    },
  };
}
