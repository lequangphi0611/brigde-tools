import { parseVnDate, type VnDate } from "../../../../../shared/vn-date.ts";
import type { ItemRef } from "./item-ref.ts";

/** Hạn muộn nhất nhận (150a); sớm nhất là `2000-01-01` của `parseVnDate`. */
export const MAX_DUE = "2099-12-31";

/** Cờ Quan trọng, hạn (150a) và mốc Đang làm (195) người dùng tự đặt cho một việc. Cả ba tuỳ chọn. */
export interface PrioritySignal {
  readonly ref: ItemRef;
  /** Mốc đánh dấu Quan trọng hiện tại (ISO UTC); `null` = không quan trọng. */
  readonly importantAt: string | null;
  /** Ngày VN, không có giờ; được phép đã qua. */
  readonly due: VnDate | null;
  /** Mốc đánh dấu Đang làm hiện tại (ISO UTC, 195); `null` = không đang làm. */
  readonly doingAt: string | null;
}

export function parseDue(raw: string): VnDate | null {
  return raw > MAX_DUE ? null : parseVnDate(raw);
}

/** Mốc của một dấu (Quan trọng, Đang làm): đánh dấu lại giữ mốc đang có; bỏ rồi đánh dấu lại thì lấy mốc mới. `changed: false` thì không cần ghi. */
export function markDecision(current: string | null, on: boolean, now: string): { readonly changed: boolean; readonly at: string | null } {
  if (on) return current === null ? { changed: true, at: now } : { changed: false, at: current };
  return { changed: current !== null, at: null };
}
