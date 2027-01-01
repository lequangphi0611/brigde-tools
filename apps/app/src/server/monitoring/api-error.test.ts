import { describe, expect, it } from "vitest";
import { apiErrorOf } from "./api-error.ts";

const post = (status: number, body: unknown) => apiErrorOf("POST", status, body);
const get = (status: number, body: unknown) => apiErrorOf("GET", status, body);

describe("apiErrorOf (221)", () => {
  it("AC-1 500 là lỗi hệ thống, cả khi thân không phải JSON", () => {
    expect(get(500, { error: "internal" })).toEqual({ kind: "system", code: "internal", detail: undefined });
    expect(post(500, undefined)).toEqual({ kind: "system", code: "http_500", detail: undefined });
  });

  it("AC-2 lời gọi hệ ngoài hỏng: mã chung của hệ ngoài kèm lý do, đọc được từ `reason`, `check` và `read`", () => {
    expect(post(502, { error: "github_failed", reason: "network" })).toEqual({ kind: "external", code: "github_failed", detail: "network" });
    expect(post(502, { error: "ai_failed", reason: "bad_output" })).toEqual({ kind: "external", code: "ai_failed", detail: "bad_output" });
    expect(get(422, { error: "jira_read_failed", read: { kind: "unreachable", reason: "timeout" } })).toEqual({ kind: "external", code: "jira_failed", detail: "timeout" });
    expect(post(422, { error: "identity_check_failed", check: { kind: "http", status: 503 } })).toEqual({ kind: "external", code: "jira_failed", detail: "http_503" });
    expect(get(422, { error: "jira_check_failed", check: { kind: "not_jira" } })).toEqual({ kind: "external", code: "jira_failed", detail: "not_jira" });
    expect(post(422, { error: "slack_check_failed", check: { reason: "slack_rate_limited", retryAfterSec: 30 } })).toEqual({ kind: "external", code: "slack_failed", detail: "slack_rate_limited" });
  });

  it("AC-4 hệ ngoài từ chối vì token hay quyền của chính người gọi là lỗi thao tác; với GET thì không ghi", () => {
    expect(post(422, { error: "jira_check_failed", check: { kind: "unauthorized" } })).toEqual({ kind: "input", code: "jira_check_failed", detail: "unauthorized" });
    expect(post(422, { error: "slack_check_failed", check: { reason: "scope_extra", scopes: ["x"] } })).toEqual({ kind: "input", code: "slack_check_failed", detail: "scope_extra" });
    expect(get(422, { error: "jira_read_failed", read: { kind: "forbidden" } })).toBeNull();
  });

  it("221 GitHub dùng tài khoản chung của app: thiếu quyền hay mất đăng nhập là của GitHub, không phải của app hay của người bấm", () => {
    for (const reason of ["scope_missing", "not_authenticated"]) {
      const expected = { kind: "external", code: "github_failed", detail: reason };
      expect([post(502, { error: "github_failed", reason }), get(502, { error: "github_failed", reason })]).toEqual([expected, expected]);
    }
    expect(post(422, { error: "slack_check_failed", check: { reason: "scope_missing", scopes: ["x"] } })).toEqual({ kind: "input", code: "slack_check_failed", detail: "scope_missing" });
  });

  it("giới hạn do app đặt không tính cho Jira", () => {
    expect(get(422, { error: "jira_read_failed", read: { kind: "too_many_issues" } })).toEqual({ kind: "system", code: "jira_read_failed", detail: "too_many_issues" });
  });

  it("AC-4 4xx của route ghi là lỗi thao tác; GET 4xx, 401 và 403 thì không ghi", () => {
    expect(post(400, { error: "invalid_input" })).toEqual({ kind: "input", code: "invalid_input", detail: undefined });
    expect(apiErrorOf("PUT", 409, { error: "ai_unavailable", reason: "key_not_set" })).toEqual({ kind: "input", code: "ai_unavailable", detail: "key_not_set" });
    expect(get(409, { error: "not_connected" })).toBeNull();
    expect(get(404, { error: "issue_not_found" })).toBeNull();
    expect(post(401, { error: "unauthenticated" })).toBeNull();
    expect(post(403, { error: "forbidden" })).toBeNull();
    expect(post(200, {})).toBeNull();
  });

  it("không đọc trường nào khác của thân, và mã trùng tên thuộc tính có sẵn của object không bị hiểu nhầm", () => {
    expect(post(409, { error: "self_grantable", title: "Tên board" })).toEqual({ kind: "input", code: "self_grantable", detail: undefined });
    expect(post(400, { error: "constructor" })).toEqual({ kind: "input", code: "constructor", detail: undefined });
  });
});
