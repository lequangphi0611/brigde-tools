import type { StoredIssue } from "./issue.ts";

/** Cách ghi một issue trong chu kỳ lấy mốc của project (013a Q-5). */
export type BaselineWrite = "insert_mark" | "membership_only" | "advance_mark";

/**
 * Chưa có issue → lưu chỉ có mốc (`insert_mark`); đã có và project khác đang giữ mốc → chỉ thêm hàng
 * `project_issue`, không đụng mốc/nội dung (`membership_only`); đã có mà không ai giữ mốc → mốc = max (`advance_mark`).
 */
export function baselineWrite(stored: Pick<StoredIssue, "ghUpdatedAt"> | undefined, heldElsewhere: boolean): BaselineWrite {
  if (stored === undefined) return "insert_mark";
  return heldElsewhere ? "membership_only" : "advance_mark";
}
