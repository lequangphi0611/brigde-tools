import type { JiraBaseUrl } from "../../../shared/ports/jira-gateway.port.ts";

/** Lý do PAT bị đánh dấu khi dùng (089 D-1): lưu ở cột `rejected_reason`, xoá khi Lưu lại. */
export type PatRejection = "jira_rejected" | "identity_changed";

/** Lý do "cần nhập lại" theo thứ tự ưu tiên (089 D-1). `url_changed`, `secret_unreadable` tính khi đọc, không lưu. */
export const NEEDS_REENTRY_REASONS = ["url_changed", "secret_unreadable", "jira_rejected", "identity_changed"] as const;
export type NeedsReentryReason = (typeof NEEDS_REENTRY_REASONS)[number];

/** Trạng thái Kết nối Jira của một người (089 D-1), tính khi đọc. */
export type JiraConnectionState =
  | { readonly state: "not_connected" }
  | { readonly state: "connected" }
  | { readonly state: "needs_reentry"; readonly reason: NeedsReentryReason };

/** Dữ kiện để tính trạng thái; `currentBaseUrl` là địa chỉ Jira hiện tại (đã đặt: chưa đặt thì application không tính kết nối). */
export interface ConnectionFacts {
  readonly currentBaseUrl: JiraBaseUrl;
  /** Người này có liên kết định danh Jira. */
  readonly linked: boolean;
  readonly pat: {
    /** Địa chỉ Jira gắn lúc lưu PAT. */
    readonly jiraBaseUrl: string;
    /** `SecretCipher.open` thành công. */
    readonly readable: boolean;
    readonly rejectedReason: PatRejection | null;
  } | null;
}

/**
 * Trạng thái kết nối (089 D-1, D-5): không có PAT → `not_connected`; có PAT → `needs_reentry` theo thứ tự `url_changed` (địa chỉ lúc
 * lưu khác địa chỉ hiện tại, so chuỗi đã chuẩn hoá) → `secret_unreadable` → `jira_rejected` → `identity_changed`; còn lại `connected`.
 * PAT không có liên kết (lệch invariant "có PAT ⇒ có liên kết") tính là `not_connected`: không bao giờ dùng PAT chưa gắn định danh. Thuần.
 */
export function connectionStateOf(facts: ConnectionFacts): JiraConnectionState {
  const { pat } = facts;
  if (pat === null || !facts.linked) return { state: "not_connected" };
  if (pat.jiraBaseUrl !== facts.currentBaseUrl) return { state: "needs_reentry", reason: "url_changed" };
  if (!pat.readable) return { state: "needs_reentry", reason: "secret_unreadable" };
  if (pat.rejectedReason !== null) return { state: "needs_reentry", reason: pat.rejectedReason };
  return { state: "connected" };
}
