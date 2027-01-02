import type { DataKind } from "../contexts/monitoring/domain/data-kind.ts";

type StoredKind = Exclude<DataKind, "free">;

/**
 * Bảng thuộc loại dữ liệu nào (228): theo tên đủ, hoặc theo phần đầu tên khi kết thúc bằng `_`. Nền tảng khai, Số đo vận hành nhận như dữ liệu. Thêm bảng
 * mới mà không khớp dòng nào thì `data-catalog.test.ts` đỏ.
 */
export const DATA_CATALOG: readonly (readonly [string, StoredKind])[] = [
  ["content", "issue_content"],
  ["content_translation", "issue_translation"],
  ["translation", "translation_cache"],
  // Danh sách board và issue, và dấu của từng người trên đó: 230 không xoá.
  ["issue", "issue_list"],
  ["issue_", "issue_list"],
  ["project_", "issue_list"],
  ["tracked_project", "issue_list"],
  ["viewing_project", "issue_list"],
  ["viewer_read_start", "issue_list"],
  ["claimable_status", "issue_list"],
  ["backlog_filter", "issue_list"],
  // Dữ liệu cá nhân: không bao giờ tự xoá (epic app-operations mục 4).
  ["todo_", "personal"],
  ["worklog_", "personal"],
  ["logging_rule_", "personal"],
  ["catchup_", "personal"],
  ["usage_", "metrics"],
  ["error_", "metrics"],
  ["speed_", "metrics"],
  ["machine_", "metrics"],
  ["setting", "other"],
  ["user_", "other"],
  ["invite_", "other"],
  ["github_login_check", "other"],
  ["ai_", "other"],
  ["whats_new_", "other"],
  ["member_", "other"],
  ["toast", "other"],
  ["job", "other"],
  ["job_content", "other"],
  ["sqlite_", "other"],
];

/** Dòng khớp với bảng; `undefined` khi chưa khai. */
export const catalogEntryOf = (table: string): readonly [string, StoredKind] | undefined =>
  DATA_CATALOG.find(([name]) => (name.endsWith("_") ? table.startsWith(name) : table === name));

/** Bảng chưa khai (chỉ xảy ra khi bỏ qua test) tính là `other`. */
export const dataKindOf = (table: string): StoredKind => catalogEntryOf(table)?.[1] ?? "other";
