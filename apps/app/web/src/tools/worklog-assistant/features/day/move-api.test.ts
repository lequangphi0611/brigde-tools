import { describe, expect, it } from "vitest";
import { moveOutcomeOf } from "./move-api.ts";

const of = (status: number, json: unknown) => moveOutcomeOf({ status, json });
const failed = (error: unknown) => of(200, { status: "failed", error });
const unsure = (error: unknown, jiraDate: unknown) => of(200, { status: "uncertain", error, jiraDate });
const lost = { kind: "unsure", stop: { kind: "lost" }, jiraDate: null };

describe("moveOutcomeOf (204)", () => {
  it("moved: giữ cảnh báo đã biết", () => {
    expect(of(200, { status: "moved", changed: true, warnings: [] })).toEqual({ kind: "moved", warnings: [] });
    expect(of(200, { status: "moved", changed: false, warnings: ["check_time", "la", "check_description"] })).toEqual({
      kind: "moved",
      warnings: ["check_time", "check_description"],
    });
  });

  it("lỗi riêng dòng", () => {
    for (const kind of ["rejected", "forbidden", "not_found"]) {
      expect(failed({ kind, messages: ["m"] }), kind).toEqual({ kind: "refused", refusal: { kind, messages: ["m"] } });
      expect(failed({ kind }), kind).toEqual({ kind: "refused", refusal: { kind, messages: [] } });
    }
    expect(failed({ kind: "not_applied" })).toEqual({ kind: "refused", refusal: { kind: "not_applied" } });
    expect(of(404, { error: "worklog_not_found" })).toEqual({ kind: "refused", refusal: { kind: "worklog_not_found" } });
    expect(of(409, { error: "worklog_restricted" })).toEqual({ kind: "refused", refusal: { kind: "worklog_restricted" } });
    expect(of(409, { error: "worklog_changed", date: "2026-12-25" })).toEqual({ kind: "refused", refusal: { kind: "worklog_changed", date: "2026-12-25" } });
  });

  it("lỗi chung, chắc chắn chưa đổi", () => {
    const stopped = (stop: unknown) => ({ kind: "stopped", stop });
    for (const kind of ["unreachable", "redirect", "not_jira"]) expect(failed({ kind }), kind).toEqual(stopped({ kind, jira: [] }));
    expect(failed({ kind: "http", status: 500, messages: ["x"] })).toEqual(stopped({ kind: "http", status: 500, jira: ["x"] }));
    expect(of(400, { error: "invalid_input" })).toEqual(stopped({ kind: "invalid" }));
    expect(of(400, { error: "invalid_date" })).toEqual(stopped({ kind: "invalid" }));
    expect(of(409, { error: "jira_url_not_set" })).toEqual(stopped({ kind: "jira_url_not_set" }));
    expect(of(409, { error: "not_connected" })).toEqual(stopped({ kind: "not_connected" }));
    expect(of(409, { error: "needs_reentry" })).toEqual(stopped({ kind: "needs_reentry" }));
    expect(of(409, { error: "needs_reentry", reason: "identity_changed" })).toEqual(stopped({ kind: "identity_changed" }));
  });

  it("jira_check_failed theo check", () => {
    const check = (c: unknown) => of(422, { error: "jira_check_failed", check: c });
    expect(check({ kind: "unreachable", reason: "timeout" })).toEqual({ kind: "stopped", stop: { kind: "unreachable", jira: [] } });
    expect(check({ kind: "redirect" })).toEqual({ kind: "stopped", stop: { kind: "redirect", jira: [] } });
    expect(check({ kind: "not_jira" })).toEqual({ kind: "stopped", stop: { kind: "not_jira", jira: [] } });
    expect(check({ kind: "http", status: 503 })).toEqual({ kind: "stopped", stop: { kind: "http", status: 503, jira: [] } });
    expect(check({ kind: "forbidden" })).toEqual({ kind: "stopped", stop: { kind: "http", status: 403, jira: [] } });
    expect(check(undefined)).toEqual(lost);
  });

  it("chưa rõ: giữ status của Jira và ngày đọc lại được", () => {
    expect(unsure({ kind: "unreachable" }, "2026-12-29")).toEqual({ kind: "unsure", stop: { kind: "uncertain" }, jiraDate: "2026-12-29" });
    expect(unsure({ kind: "http", status: 500 }, null)).toEqual({ kind: "unsure", stop: { kind: "uncertain", status: 500 }, jiraDate: null });
    expect(of(409, { error: "move_in_progress" })).toEqual({ kind: "unsure", stop: { kind: "move_in_progress" }, jiraDate: null });
  });

  it("mọi thứ ngoài bảng là chưa rõ", () => {
    const odd = [
      moveOutcomeOf(null),
      of(500, { error: "internal" }),
      of(502, null),
      of(504, "<html>"),
      of(200, {}),
      of(200, { status: "moved" }),
      of(409, { error: "la" }),
      of(409, { error: "worklog_changed" }),
      of(404, { error: "not_found" }),
      of(403, { error: "forbidden" }),
      failed({ kind: "la" }),
      failed({ kind: "http" }),
      failed(undefined),
      unsure({ kind: "unreachable" }, "hôm qua"),
    ];
    for (const outcome of odd) expect(outcome).toEqual(lost);
  });
});
