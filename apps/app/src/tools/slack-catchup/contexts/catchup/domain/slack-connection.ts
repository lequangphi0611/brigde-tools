import type { SlackAuthInfo, SlackCallFailure, SlackUserToken } from "../../../shared/ports/slack-gateway.port.ts";
import { isEnterpriseDomain, type AllowedWorkspace } from "./allowed-workspace.ts";
import { printableScope, slackScopeCheck } from "./slack-scopes.ts";
import { slackWorkspaceMatch, type SlackAllowedDomain } from "./slack-workspace.ts";

/** Kết nối Slack của một người ở một workspace (174, ADR-0070). Thuần; không hàm nào đưa token vào lỗi hay kết quả. */

/** Người dùng Slack và workspace mà token thuộc về, theo `auth.test`. */
export interface SlackIdentity {
  readonly teamId: string;
  readonly userId: string;
  readonly enterpriseId: string | null;
}

/** Token đọc được nhưng ngoài phạm vi cho phép. */
export type SlackAuthRefusal =
  | { readonly reason: "scope_unreadable" | "org_wide_token" | "enterprise_missing" | "enterprise_mismatch" }
  /** Tên scope đã lọc để in được. */
  | { readonly reason: "scope_extra" | "scope_missing"; readonly scopes: readonly string[] }
  /** `matchesWorkspaceId`: workspace khác trong danh sách mà token này thuộc về; `null` = ngoài danh sách. */
  | { readonly reason: "workspace_mismatch"; readonly matchesWorkspaceId: number | null };

/** Slack không trả lời dùng được, hoặc từ chối chính token. */
export type SlackCallRefusal =
  | { readonly reason: "token_rejected" | "slack_unreachable" | "slack_error" }
  | { readonly reason: "slack_rate_limited"; readonly retryAfterSec: number | null };

export type SlackCheckFailure = SlackAuthRefusal | SlackCallRefusal;

export interface SlackAuthExpectation {
  readonly domain: SlackAllowedDomain;
  readonly workspace: AllowedWorkspace;
  /** Cả danh sách, để nói token thuộc workspace nào khi dán nhầm chỗ. */
  readonly workspaces: readonly AllowedWorkspace[];
  /** `enterprise_id` của mọi kết nối khác đang có. */
  readonly otherEnterpriseIds: readonly string[];
}

export type SlackAuthCheck = { readonly ok: true; readonly identity: SlackIdentity } | { readonly ok: false; readonly failure: SlackCheckFailure };

const refuse = (failure: SlackCheckFailure): SlackAuthCheck => ({ ok: false, failure });
const printable = (scopes: readonly string[]): readonly string[] => [...new Set(scopes.map(printableScope))];

/**
 * Token có được dùng cho workspace này không (174 AC-2, AC-3), theo thứ tự: scope, loại cài đặt, host, tổ chức. Domain tổ chức: host
 * `<workspace>.slack.com` không nói thuộc tổ chức nào, nên `enterprise_id` phải có và giống mọi kết nối khác.
 */
export function checkSlackAuth(auth: SlackAuthInfo, expected: SlackAuthExpectation): SlackAuthCheck {
  const scopes = slackScopeCheck(auth.scopes);
  if (scopes.kind === "unreadable") return refuse({ reason: "scope_unreadable" });
  if (scopes.kind === "extra") return refuse({ reason: "scope_extra", scopes: printable(scopes.extra) });
  if (scopes.kind === "missing") return refuse({ reason: "scope_missing", scopes: printable(scopes.missing) });
  if (auth.isEnterpriseInstall) return refuse({ reason: "org_wide_token" });
  if (slackWorkspaceMatch(auth.url, expected.workspace.host).kind !== "match") {
    const other = expected.workspaces.find((w) => slackWorkspaceMatch(auth.url, w.host).kind === "match");
    return refuse({ reason: "workspace_mismatch", matchesWorkspaceId: other?.id ?? null });
  }
  if (!auth.teamId || !auth.userId) return refuse({ reason: "slack_error" });
  const enterpriseId = auth.enterpriseId || null;
  if (isEnterpriseDomain(expected.domain)) {
    if (enterpriseId === null) return refuse({ reason: "enterprise_missing" });
    if (expected.otherEnterpriseIds.some((id) => id !== enterpriseId)) return refuse({ reason: "enterprise_mismatch" });
  }
  return { ok: true, identity: { teamId: auth.teamId, userId: auth.userId, enterpriseId } };
}

/**
 * Mã lỗi Slack nghĩa là chính token không dùng được nữa (tài liệu Slack, trang `auth.test`, đọc 2026-12-24). Mã khác → `slack_error`: không kết luận token hỏng.
 */
const TOKEN_REJECTED_CODES: ReadonlySet<string> = new Set(["account_inactive", "invalid_auth", "not_allowed_token_type", "not_authed", "team_access_not_granted", "token_expired", "token_revoked"]);

export function slackCallRefusal(failure: SlackCallFailure): SlackCallRefusal {
  switch (failure.kind) {
    case "slack_error":
      return { reason: TOKEN_REJECTED_CODES.has(failure.code) ? "token_rejected" : "slack_error" };
    case "rate_limited":
      return { reason: "slack_rate_limited", retryAfterSec: failure.retryAfterSec };
    case "unreachable":
      return { reason: "slack_unreachable" };
    default:
      return { reason: "slack_error" };
  }
}

/** Lý do lưu lại khi token đã lưu không còn đạt. */
export type ConnectionRejection = "slack_rejected" | "scope_changed" | "workspace_changed";

/** Kết quả kiểm lại có làm kết nối cần nhập lại không; `null` = không kết luận được (Slack không trả lời), giữ nguyên trạng thái. */
export function rejectionOf(failure: SlackCheckFailure): ConnectionRejection | null {
  switch (failure.reason) {
    case "token_rejected":
      return "slack_rejected";
    case "scope_extra":
    case "scope_missing":
      return "scope_changed";
    case "org_wide_token":
    case "workspace_mismatch":
    case "enterprise_missing":
    case "enterprise_mismatch":
      return "workspace_changed";
    default:
      return null;
  }
}

export type SlackConnectionState =
  | { readonly state: "not_connected" }
  | { readonly state: "connected" }
  | { readonly state: "needs_reentry"; readonly reason: ConnectionRejection | "secret_unreadable" };

export function slackConnectionStateOf(stored: { readonly readable: boolean; readonly rejectedReason: ConnectionRejection | null } | null): SlackConnectionState {
  if (stored === null) return { state: "not_connected" };
  if (!stored.readable) return { state: "needs_reentry", reason: "secret_unreadable" };
  return stored.rejectedReason === null ? { state: "connected" } : { state: "needs_reentry", reason: stored.rejectedReason };
}

/** Độ dài tối thiểu để dạng che lộ 4 ký tự cuối; token thật dài hơn nhiều. */
const HINT_TAIL_MIN_LENGTH = 32;

/** Dạng che để người dùng nhận ra token: `…` + 4 ký tự cuối; token ngắn chỉ `…`. */
export const maskSlackUserToken = (token: SlackUserToken): string => `…${token.length >= HINT_TAIL_MIN_LENGTH ? token.slice(-4) : ""}`;
