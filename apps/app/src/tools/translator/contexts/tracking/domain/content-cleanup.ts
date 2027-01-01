import { addVnDays, vnDateOf, vnDayBounds } from "../../../../../shared/vn-date.ts";
import { hasCleanedContents, type StoredIssue } from "./issue.ts";

/** Số ngày đóng trước khi dọn (230, epic app-operations mục 4): khoảng admin chỉnh được và số gợi ý. */
export const CLEANUP_DAYS = { min: 14, max: 365, suggested: 30 } as const;

export const isCleanupDays = (days: number): boolean => Number.isInteger(days) && days >= CLEANUP_DAYS.min && days <= CLEANUP_DAYS.max;

/** Luật dọn đang bật; không có luật = tắt. */
export interface CleanupRule {
  readonly afterDays: number;
  readonly enabledAt: string;
  /** `userId` của admin đặt luật (mờ với Tracking). */
  readonly enabledBy: number;
  /** (231) Admin đã xem trước cả bộ đệm bản dịch. `false` (luật bật trước 231): chỉ dọn issue, chưa đụng bộ đệm. */
  readonly includesCache: boolean;
}

/** Board quét được trong khoảng này thì app biết chắc issue trên đó còn đóng hay không. */
export const FRESH_SCAN_MS = 24 * 60 * 60_000;
const DAY_MS = 24 * 60 * 60_000;

/** Mốc: việc gì xảy ra sau lúc này thì còn quá mới để dọn. */
export const cleanupCutoff = (afterDays: number, now: Date): number => now.getTime() - afterDays * DAY_MS;

/**
 * (231) Bản dịch trong bộ đệm làm trước mốc này (ISO UTC) là cũ. Lấy đầu ngày giờ VN để danh sách đứng yên cả ngày: lấy theo giờ phút thì giữa lúc admin xem
 * và lúc bấm xác nhận đã có thêm đoạn tới hạn, và lần nào cũng phải xem lại.
 */
export const cacheCutoff = (afterDays: number, now: Date): string => vnDayBounds(addVnDays(vnDateOf(now), -afterDays)).start.toISOString();

export const isFreshScan = (lastPolledAt: string | null, now: Date): boolean => lastPolledAt !== null && now.getTime() - Date.parse(lastPolledAt) <= FRESH_SCAN_MS;

/**
 * Vì sao issue đóng đủ lâu mà vẫn được giữ. `pinned`, `interested`, `unread`: có người Ghim, bấm Quan tâm, tự đánh dấu chưa đọc. `involved`: đang Quan tâm vì được nhắc tên hay đã
 * comment. `updated`: GitHub có thay đổi trong khoảng ngưỡng. `used`: có người tải lại hoặc dịch trong khoảng ngưỡng. `translating`: còn việc dịch.
 */
export type CleanupHold = "pinned" | "interested" | "unread" | "involved" | "updated" | "used" | "translating";
export const CLEANUP_HOLDS: readonly CleanupHold[] = ["pinned", "interested", "unread", "updated", "used", "translating", "involved"];

/** Issue đóng đủ lâu và còn nội dung để dọn. Vắng `closedSince` là chưa biết đóng từ lúc nào: không dọn. */
export function isCleanupDue(issue: Pick<StoredIssue, "closed" | "closedSince" | "contentsLoaded" | "contentsCleanedAt" | "contentsFetchedAt">, cutoff: number): boolean {
  return issue.closed && issue.closedSince !== undefined && issue.contentsLoaded && !hasCleanedContents(issue) && Date.parse(issue.closedSince) <= cutoff;
}

export interface CleanupFacts {
  readonly pinned: boolean;
  readonly interested: boolean;
  /** Có người bấm "Đánh dấu chưa đọc" mà chưa mở lại (không phải chưa đọc vì có bản dịch mới). */
  readonly markedUnread: boolean;
  /** Lần cuối app thấy GitHub cập nhật issue. */
  readonly ghUpdatedAt: string;
  /** Lần cuối có người tự tải nội dung, và lần cuối có bản dịch mới. */
  readonly usedAt: readonly (string | null | undefined)[];
  readonly translating: boolean;
}

/** Lý do giữ đầu tiên; `null` = dọn được, nếu không ai `involved` (đọc comment tốn hơn nên bên gọi xét sau cùng). */
export function cleanupHold(facts: CleanupFacts, cutoff: number): CleanupHold | null {
  const recent = (at: string | null | undefined): boolean => at != null && Date.parse(at) > cutoff;
  if (facts.pinned) return "pinned";
  if (facts.interested) return "interested";
  if (facts.markedUnread) return "unread";
  if (recent(facts.ghUpdatedAt)) return "updated";
  if (facts.usedAt.some(recent)) return "used";
  return facts.translating ? "translating" : null;
}

/** GitHub vừa nói issue còn đóng và không ai đụng tới trong khoảng ngưỡng: đủ để dọn issue app không còn quét. */
export const isStillClosed = (seen: { readonly state: "OPEN" | "CLOSED"; readonly updatedAt: string } | undefined, cutoff: number): boolean =>
  seen !== undefined && seen.state === "CLOSED" && Date.parse(seen.updatedAt) <= cutoff;
