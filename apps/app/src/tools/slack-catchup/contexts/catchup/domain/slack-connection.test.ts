import { describe, expect, it } from "vitest";
import type { SlackAuthInfo, SlackUserToken } from "../../../shared/ports/slack-gateway.port.ts";
import type { AllowedWorkspace } from "./allowed-workspace.ts";
import { checkSlackAuth, maskSlackUserToken, rejectionOf, slackCallRefusal, slackConnectionStateOf, type SlackAuthExpectation } from "./slack-connection.ts";
import { ALLOWED_SLACK_USER_SCOPES } from "./slack-scopes.ts";
import { parseSlackAllowedDomain } from "./slack-workspace.ts";

const host = (raw: string) => parseSlackAllowedDomain(raw)!;
const workspace = (id: number, raw: string): AllowedWorkspace => ({ id, name: `W${id}`, host: host(raw), addedAt: "t0" });
const A = workspace(1, "duan-a");
const B = workspace(2, "duan-b");
const auth = (over: Partial<SlackAuthInfo> = {}): SlackAuthInfo => ({
  url: "https://duan-a.slack.com/",
  teamId: "T1",
  userId: "U1",
  enterpriseId: "E1",
  isEnterpriseInstall: false,
  scopes: [...ALLOWED_SLACK_USER_SCOPES, "identify"],
  ...over,
});
const org: SlackAuthExpectation = { domain: host("congty.enterprise.slack.com"), workspace: A, workspaces: [A, B], otherEnterpriseIds: [] };
const single: SlackAuthExpectation = { domain: A.host, workspace: A, workspaces: [A], otherEnterpriseIds: [] };
const failure = (a: SlackAuthInfo, e: SlackAuthExpectation) => {
  const r = checkSlackAuth(a, e);
  return r.ok ? null : r.failure;
};

describe("174 AC-2 kiểm token với workspace", () => {
  it("đạt → định danh Slack", () => {
    expect(checkSlackAuth(auth(), org)).toEqual({ ok: true, identity: { teamId: "T1", userId: "U1", enterpriseId: "E1" } });
    expect(checkSlackAuth(auth(), { ...org, otherEnterpriseIds: ["E1"] }).ok).toBe(true);
  });

  it("scope: không đọc được, thừa (kể cả đang thiếu), thiếu; tên scope lạ được lọc", () => {
    expect(failure(auth({ scopes: null }), org)).toEqual({ reason: "scope_unreadable" });
    expect(failure(auth({ scopes: ["chat:write", "BAD\nSCOPE", "chat:write"] }), org)).toEqual({ reason: "scope_extra", scopes: ["chat:write", "other"] });
    expect(failure(auth({ scopes: ["channels:read", "channels:history", "users:read"] }), org)).toEqual({ reason: "scope_missing", scopes: ["groups:read", "groups:history"] });
  });

  it("token cả tổ chức bị từ chối dù host khớp", () => {
    expect(failure(auth({ isEnterpriseInstall: true }), org)).toEqual({ reason: "org_wide_token" });
  });

  it("host lệch: nói workspace nào trong danh sách khớp, ngoài danh sách thì null", () => {
    expect(failure(auth({ url: "https://duan-b.slack.com/" }), org)).toEqual({ reason: "workspace_mismatch", matchesWorkspaceId: 2 });
    for (const url of ["https://khac.slack.com/", "https://duan-a.slack.com.evil.test/", "http://duan-a.slack.com/", "https://congty.enterprise.slack.com/", null]) {
      expect([url, failure(auth({ url }), org)]).toEqual([url, { reason: "workspace_mismatch", matchesWorkspaceId: null }]);
    }
  });

  it("thiếu team id hay user id → slack_error", () => {
    expect(failure(auth({ teamId: null }), org)).toEqual({ reason: "slack_error" });
    expect(failure(auth({ userId: "" }), org)).toEqual({ reason: "slack_error" });
  });
});

describe("174 AC-3 cùng một tổ chức", () => {
  it("domain tổ chức: phải có enterprise_id và giống mọi kết nối khác", () => {
    expect(failure(auth({ enterpriseId: null }), org)).toEqual({ reason: "enterprise_missing" });
    expect(failure(auth({ enterpriseId: "" }), org)).toEqual({ reason: "enterprise_missing" });
    expect(failure(auth(), { ...org, otherEnterpriseIds: ["E2"] })).toEqual({ reason: "enterprise_mismatch" });
  });

  it("domain thường: không xét enterprise_id", () => {
    expect(checkSlackAuth(auth({ enterpriseId: null }), { ...single, otherEnterpriseIds: ["E2"] })).toMatchObject({ ok: true, identity: { enterpriseId: null } });
  });
});

describe("174 AC-4, AC-7 lỗi gọi Slack và đánh dấu cần nhập lại", () => {
  it("chỉ mã nói về chính token mới là token_rejected", () => {
    for (const code of ["invalid_auth", "token_revoked", "token_expired", "account_inactive", "not_authed", "not_allowed_token_type", "team_access_not_granted"]) {
      expect([code, slackCallRefusal({ kind: "slack_error", code })]).toEqual([code, { reason: "token_rejected" }]);
    }
    for (const code of ["internal_error", "service_unavailable", "team_added_to_org", "other"]) expect([code, slackCallRefusal({ kind: "slack_error", code })]).toEqual([code, { reason: "slack_error" }]);
    expect(slackCallRefusal({ kind: "rate_limited", retryAfterSec: 30 })).toEqual({ reason: "slack_rate_limited", retryAfterSec: 30 });
    expect(slackCallRefusal({ kind: "unreachable", reason: "dns" })).toEqual({ reason: "slack_unreachable" });
    for (const f of [{ kind: "http_status", status: 500 }, { kind: "redirected" }, { kind: "bad_response" }] as const) expect(slackCallRefusal(f)).toEqual({ reason: "slack_error" });
  });

  it("rejectionOf: Slack không trả lời được thì không kết luận", () => {
    expect(rejectionOf({ reason: "token_rejected" })).toBe("slack_rejected");
    expect(rejectionOf({ reason: "scope_extra", scopes: [] })).toBe("scope_changed");
    expect(rejectionOf({ reason: "scope_missing", scopes: [] })).toBe("scope_changed");
    for (const reason of ["org_wide_token", "enterprise_missing", "enterprise_mismatch"] as const) expect(rejectionOf({ reason })).toBe("workspace_changed");
    expect(rejectionOf({ reason: "workspace_mismatch", matchesWorkspaceId: null })).toBe("workspace_changed");
    for (const reason of ["slack_error", "slack_unreachable", "scope_unreadable"] as const) expect(rejectionOf({ reason })).toBeNull();
    expect(rejectionOf({ reason: "slack_rate_limited", retryAfterSec: null })).toBeNull();
  });
});

describe("174 AC-5, AC-6 dạng che, trạng thái", () => {
  it("dạng che: 4 ký tự cuối, token ngắn không lộ gì", () => {
    expect(maskSlackUserToken("xoxp-fake-000000000000000000000000WXYZ" as SlackUserToken)).toBe("…WXYZ");
    expect(maskSlackUserToken("xoxp-fake-000001" as SlackUserToken)).toBe("…");
  });

  it("trạng thái; không mở được thắng mọi lý do khác", () => {
    expect(slackConnectionStateOf(null)).toEqual({ state: "not_connected" });
    expect(slackConnectionStateOf({ readable: true, rejectedReason: null })).toEqual({ state: "connected" });
    expect(slackConnectionStateOf({ readable: true, rejectedReason: "scope_changed" })).toEqual({ state: "needs_reentry", reason: "scope_changed" });
    expect(slackConnectionStateOf({ readable: false, rejectedReason: "scope_changed" })).toEqual({ state: "needs_reentry", reason: "secret_unreadable" });
  });
});
