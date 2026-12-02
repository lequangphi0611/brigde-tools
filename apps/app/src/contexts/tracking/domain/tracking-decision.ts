import type { IssueStamp } from "./github-view.ts";
import { isIssueClosed, type CloseRule } from "./close-rule.ts";
import { isListening, type StoredIssue } from "./issue.ts";
import { isAfter } from "./timestamps.ts";

export type TrackingDecisionKind = "baseline" | "store_closed" | "skip_closed" | "discover" | "refresh" | "refresh_silent" | "unchanged";

export interface TrackingDecision {
  readonly kind: TrackingDecisionKind;
  /** Issue đóng theo `CloseRule` trong lần quét này. */
  readonly closed: boolean;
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
  stored: Pick<StoredIssue, "ghUpdatedAt" | "listening"> | undefined;
  closeRule: CloseRule;
  baselined: boolean;
}): TrackingDecision {
  const { stamp, stored, closeRule, baselined } = input;
  const closed = isIssueClosed(stamp, closeRule);
  if (!baselined) return { kind: "baseline", closed };
  if (closed) return { kind: stored ? "skip_closed" : "store_closed", closed };
  if (!stored) return { kind: "discover", closed };
  if (!isAfter(stamp.updatedAt, stored.ghUpdatedAt)) return { kind: "unchanged", closed };
  // 006b: issue không theo dõi vẫn lấy chi tiết và lưu nội dung, nhưng im lặng (không event → không job, không toast).
  return { kind: isListening(stored) ? "refresh" : "refresh_silent", closed };
}
