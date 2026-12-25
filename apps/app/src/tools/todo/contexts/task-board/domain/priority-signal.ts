import { parseVnDate, type VnDate } from "../../../../../shared/vn-date.ts";
import type { ItemRef } from "./item-ref.ts";

/** Hạn muộn nhất nhận (150a); sớm nhất là `2000-01-01` của `parseVnDate`. */
export const MAX_DUE = "2099-12-31";

/** Cờ Quan trọng và hạn người dùng tự đặt cho một việc (150a). Cả hai tuỳ chọn. */
export interface PrioritySignal {
  readonly ref: ItemRef;
  /** Mốc đánh dấu Quan trọng hiện tại (ISO UTC); `null` = không quan trọng. */
  readonly importantAt: string | null;
  /** Ngày VN, không có giờ; được phép đã qua. */
  readonly due: VnDate | null;
}

export function parseDue(raw: string): VnDate | null {
  return raw > MAX_DUE ? null : parseVnDate(raw);
}

/** Đánh dấu lại giữ mốc đang có; bỏ rồi đánh dấu lại thì lấy mốc mới. `changed: false` thì không cần ghi. */
export function importantDecision(current: string | null, important: boolean, now: string): { readonly changed: boolean; readonly importantAt: string | null } {
  if (important) return current === null ? { changed: true, importantAt: now } : { changed: false, importantAt: current };
  return { changed: current !== null, importantAt: null };
}
