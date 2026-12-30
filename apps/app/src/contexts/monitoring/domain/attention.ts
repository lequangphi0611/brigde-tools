import { vnDateOf } from "../../../shared/vn-date.ts";
import { isMostlyDown } from "./bottleneck.ts";

/** Mức của một việc (227): `now` nên làm ngay (việc nặng, được báo trên máy chạy app); `look` cần xem; `info` để biết, không tính vào số ở menu. */
export type AttentionLevel = "now" | "look" | "info";

const MINUTE_MS = 60_000;
const HOUR_MS = 60 * MINUTE_MS;
const GIB = 1024 ** 3;

/** Lần hỏng đầu và lần hỏng cuối cách nhau từ ngần này thì sự cố là kéo dài. */
export const LASTING_OUTAGE_MS = 30 * MINUTE_MS;
/** Từ ngần này người gặp thì hệ vượt ngưỡng đã là nặng, dù phần lớn lần gọi vẫn được. */
export const MANY_AFFECTED = 5;
/** Ổ chứa dữ liệu còn dưới chừng này thì nêu, và thì là việc nặng. */
export const DISK_LOOK_BYTES = 5 * GIB;
export const DISK_NOW_BYTES = 2 * GIB;
/** Sao lưu mỗi ngày một bản: bản tốt gần nhất cũ hơn chừng này là đã hỏng vài lần liền. */
export const BACKUP_STALE_MS = 26 * HOUR_MS;
/** Hai thông báo của cùng một việc cách nhau ít nhất chừng này, để không báo lại ngay sau nửa đêm. */
export const NOTICE_GAP_MS = 8 * HOUR_MS;
/** Một lỗi của app lặp từ ngần này lần trong ngày thì nêu. */
export const APP_ERROR_MIN = 3;

export interface OutageFacts {
  readonly from: string;
  readonly to: string;
  /** Số người tự mình gặp lần hỏng của hệ ngoài. */
  readonly people: number;
  /** Số lần hỏng của việc nền. */
  readonly unattributed: number;
  /** Các lần gọi hệ đó lúc này. */
  readonly now: { readonly count: number; readonly failed: number; readonly limited: number };
  /** Hệ đó đang vượt ngưỡng (226). */
  readonly over: boolean;
}

/**
 * Sự cố đang diễn ra đã nặng chưa. Riêng việc kéo dài thì chưa đủ: hai lần chập chờn cách nhau nửa giờ cũng thành một sự cố, nên phải có từ nửa số lần
 * gọi không được (kể cả bị bảo gọi chậm lại, như khi AI hết hạn mức), hoặc nhiều người gặp trong lúc vượt ngưỡng. Một người gặp thì chưa phải việc nặng.
 */
export function isSevereOutage({ from, to, people, unattributed, now, over }: OutageFacts): boolean {
  if (Date.parse(to) - Date.parse(from) < LASTING_OUTAGE_MS) return false;
  if (people < 2 && unattributed === 0) return false;
  return isMostlyDown(now) || (over && people >= MANY_AFFECTED);
}

/** `null` khi còn đủ chỗ, hoặc chưa đọc được ổ đĩa. */
export function diskLevel(freeBytes: number | null): AttentionLevel | null {
  if (freeBytes === null || freeBytes >= DISK_LOOK_BYTES) return null;
  return freeBytes < DISK_NOW_BYTES ? "now" : "look";
}

export const CORRUPT_DATABASE = "corrupt";

/** Lần sao lưu gần nhất đã hỏng: app tự thử lại mỗi giờ, nên chỉ nặng khi dữ liệu gốc hỏng hoặc không còn bản nào đủ mới. */
export function backupLevel({ reason, lastGoodAt }: { readonly reason: string; readonly lastGoodAt: string | null }, now: Date): AttentionLevel {
  const age = lastGoodAt === null ? null : now.getTime() - Date.parse(lastGoodAt);
  // Bản mang giờ ở tương lai (đồng hồ máy từng chạy sai) không chứng minh được là mới.
  return reason === CORRUPT_DATABASE || age === null || age < 0 || age > BACKUP_STALE_MS ? "now" : "look";
}

/** Lỗi của app không đáng nêu ở trang Cần xử lý: đã có dòng riêng, hoặc admin không làm gì được. */
export function isIgnoredAppError({ code, source }: { readonly code: string; readonly source: string }): boolean {
  const base = code.split(":", 1)[0];
  return base === "backup_failed" // có dòng Sao lưu
    || base === "asset_failed" // tab mở từ bản cũ sau khi deploy
    || (base === "promise_rejected" && source === "web") // không rõ ở đâu trong app, có thể do tiện ích trình duyệt
    || code === "toast_failed:unsupported_platform"; // máy không có thông báo: mỗi issue mới lặp lại một lần
}

/** Đã tới lúc báo một việc chưa: mỗi ngày VN một lần, cách lần trước đủ lâu. `last` ở tương lai (đồng hồ được chỉnh lại) coi như chưa báo. */
export function isNoticeDue(last: string | null, now: Date): boolean {
  if (last === null) return true;
  const at = new Date(last);
  const gap = now.getTime() - at.getTime();
  return !(gap >= 0) || (gap >= NOTICE_GAP_MS && vnDateOf(now) > vnDateOf(at));
}
