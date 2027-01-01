import type { IssueStamp } from "./github-view.ts";
import { isIssueClosed, type CloseRule } from "./close-rule.ts";
import { effectiveClosed } from "./effective-closed.ts";
import { isListening, type StoredIssue } from "./issue.ts";
import { isAfter } from "./timestamps.ts";

export type TrackingDecisionKind = "baseline" | "store_closed" | "skip_closed" | "discover" | "refresh" | "refresh_silent" | "unchanged";

export interface TrackingDecision {
  readonly kind: TrackingDecisionKind;
  /** Đóng hiệu lực (013a): đóng theo `CloseRule` của project này VÀ trên mọi board khác đang tính. */
  readonly closed: boolean;
  /** Đóng theo `CloseRule` của project đang quét; `PollCycle` ghi vào `project_issue.closed`. */
  readonly closedHere: boolean;
}

/** `discover`, `refresh` và `refresh_silent` cần lấy chi tiết. */
export function needsDetails(kind: TrackingDecisionKind): boolean {
  return kind === "discover" || kind === "refresh" || kind === "refresh_silent";
}

/**
 * Chỗ duy nhất quyết định "có theo dõi issue này trong chu kỳ này không" (005b). 006b / 019 chỉ sửa hàm này.
 * Không dùng Clock: chỉ so mốc GitHub với mốc GitHub đã lưu.
 */
export function trackingDecision(input: {
  stamp: Pick<IssueStamp, "updatedAt" | "state" | "status">;
  stored: (Pick<StoredIssue, "ghUpdatedAt" | "listening"> & Partial<Pick<StoredIssue, "closed" | "contentsLoaded" | "contentsCleanedAt">>) | undefined;
  closeRule: CloseRule;
  baselined: boolean;
  /** 013a: trạng thái đóng của issue trên các board khác đang tính (project đang theo dõi, `onBoard`). Mặc định không có. */
  otherBoards?: readonly { readonly closed: boolean }[];
  /** 013a: issue đã có hàng `project_issue` của project đang quét. Mặc định `true` (không áp dụng ca discover bù). */
  onThisBoard?: boolean;
  /** 013a: `baselinedAt` của project gốc của issue đã lưu (null/undefined = chưa lấy mốc/không biết). */
  originBaselinedAt?: string | null | undefined;
  /**
   * 105 (D-2): tập assignee của lần quét có login được thêm so với tập đã lưu (`assigneeChange(...).added` khác rỗng).
   * Mặc định `false`.
   */
  assigneesAdded?: boolean;
  /** 018: board đang quét bù thì là lúc nó bị tạm dừng; vắng hoặc null = vòng thường. */
  pausedAt?: string | null | undefined;
}): TrackingDecision {
  const { stamp, stored, closeRule, baselined, otherBoards = [], onThisBoard = true, originBaselinedAt, assigneesAdded = false, pausedAt } = input;
  const closedHere = isIssueClosed(stamp, closeRule);
  const closed = effectiveClosed(closedHere, otherBoards);
  if (!baselined) return { kind: "baseline", closed, closedHere };
  if (closed) return { kind: stored ? "skip_closed" : "store_closed", closed, closedHere };
  if (!stored) return { kind: "discover", closed, closedHere };
  // 013a: board khác (seq nhỏ hơn) đã lưu issue chỉ có mốc vì thấy nó đóng; ở đây nó mở hiệu lực và chưa từng được phát hiện.
  // `onThisBoard = false` loại issue lấy mốc lúc baseline của project này (đã có hàng) khỏi ca này.
  // Chỉ khi issue được lưu SAU lần lấy mốc của project gốc: issue cũ nằm ở cột Done lúc lấy mốc không được báo "mới" (Q-5).
  if (!onThisBoard && stored.closed === true && stored.contentsLoaded === false && originBaselinedAt != null && isAfter(stored.ghUpdatedAt, originBaselinedAt)) return { kind: "discover", closed, closedHere };
  // 018: issue tới board này trong lúc tạm dừng, mà một board thêm vào trong lúc đó đã lấy mốc nó như issue cũ: không tạm dừng thì nó đã được phát hiện ở đây.
  if (!onThisBoard && pausedAt != null && stored.contentsLoaded === false && originBaselinedAt != null && isAfter(originBaselinedAt, pausedAt)) return { kind: "discover", closed, closedHere };
  // 230: nội dung đã dọn mà issue mở lại thì lấy lại, kể cả khi mốc không đổi (kéo ra khỏi cột Done, sửa quy tắc đóng).
  if (stored.contentsCleanedAt === undefined && !isAfter(stamp.updatedAt, stored.ghUpdatedAt)) {
    // 105 (D-2): issue chỉ có mốc, mở hiệu lực, vừa được assign mà mốc không đổi → lấy chi tiết và lưu im lặng (chuông có title,
    // đọc được). Issue đã tải nội dung không lấy chi tiết chỉ vì đổi assignee.
    if (assigneesAdded && stored.contentsLoaded === false) return { kind: "refresh_silent", closed, closedHere };
    return { kind: "unchanged", closed, closedHere };
  }
  // 006b: issue không theo dõi vẫn lấy chi tiết và lưu nội dung, nhưng im lặng (không event → không job, không toast).
  return { kind: isListening(stored) ? "refresh" : "refresh_silent", closed, closedHere };
}
