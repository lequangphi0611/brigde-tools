import { describe, expect, it } from "vitest";
import { jiraLine } from "./jira-line.ts";

describe("dòng [jira] (088 D-7, AC-16)", () => {
  it("URL_SET: chỉ người đặt và scheme", () => {
    expect(jiraLine.urlSet(7, "https")).toBe("[jira] URL_SET by=7 scheme=https");
    expect(jiraLine.urlSet(1, "http")).toBe("[jira] URL_SET by=1 scheme=http");
  });

  it.each([
    [{ kind: "ok", version: "9.12.0", pat: "supported" }, "[jira] SERVER_CHECK result=ok pat=supported"],
    [{ kind: "ok", version: "8.13.5", pat: "unsupported" }, "[jira] SERVER_CHECK result=ok pat=unsupported"],
    [{ kind: "ok", version: "1001.0.0", pat: "cloud" }, "[jira] SERVER_CHECK result=ok pat=cloud"],
    [{ kind: "auth_required" }, "[jira] SERVER_CHECK result=auth_required"],
    [{ kind: "redirect" }, "[jira] SERVER_CHECK result=redirect"],
    [{ kind: "http", status: 404 }, "[jira] SERVER_CHECK result=http status=404"],
    [{ kind: "not_jira" }, "[jira] SERVER_CHECK result=not_jira"],
    [{ kind: "unreachable", reason: "dns" }, "[jira] SERVER_CHECK result=unreachable reason=dns"],
  ] as const)("SERVER_CHECK %j: chỉ mã, không phiên bản", (check, line) => {
    expect(jiraLine.serverCheck(check)).toBe(line);
    expect(jiraLine.serverCheck(check)).not.toMatch(/\d+\.\d+/);
  });
});

describe("dòng [jira] của kết nối PAT (089 D-8, AC-22)", () => {
  it("PAT_SAVED, PAT_DELETED, PAT_NEEDS_REENTRY, LINK_REMOVED", () => {
    expect(jiraLine.patSaved(7, "created")).toBe("[jira] PAT_SAVED by=7 link=created");
    expect(jiraLine.patSaved(7, "kept")).toBe("[jira] PAT_SAVED by=7 link=kept");
    expect(jiraLine.patDeleted(7)).toBe("[jira] PAT_DELETED by=7");
    expect(jiraLine.patNeedsReentry(7, "jira_rejected")).toBe("[jira] PAT_NEEDS_REENTRY user=7 cause=jira_rejected");
    expect(jiraLine.patNeedsReentry(7, "identity_changed")).toBe("[jira] PAT_NEEDS_REENTRY user=7 cause=identity_changed");
    expect(jiraLine.linkRemoved(7, 1, "deleted")).toBe("[jira] LINK_REMOVED user=7 by=1 pat=deleted");
    expect(jiraLine.linkRemoved(7, 1, "none")).toBe("[jira] LINK_REMOVED user=7 by=1 pat=none");
  });

  it("PAT_SAVE_REFUSED và PAT_CHECK: reason/result + status/cause tuỳ chọn", () => {
    expect(jiraLine.patSaveRefused(7, "invalid_token")).toBe("[jira] PAT_SAVE_REFUSED by=7 reason=invalid_token");
    expect(jiraLine.patSaveRefused(7, "http", { status: 503 })).toBe("[jira] PAT_SAVE_REFUSED by=7 reason=http status=503");
    expect(jiraLine.patSaveRefused(7, "unreachable", { cause: "timeout" })).toBe("[jira] PAT_SAVE_REFUSED by=7 reason=unreachable cause=timeout");
    expect(jiraLine.patCheck(7, "ok")).toBe("[jira] PAT_CHECK by=7 result=ok");
    expect(jiraLine.patCheck(7, "redirect", { status: 302 })).toBe("[jira] PAT_CHECK by=7 result=redirect status=302");
    expect(jiraLine.patCheck(7, "unreachable", { cause: "dns" })).toBe("[jira] PAT_CHECK by=7 result=unreachable cause=dns");
  });
});

describe("dòng [jira] WORKLOG_READ (090 D-9, AC-17)", () => {
  const W = { id: "1", issueKey: "ABC-1", issueSummary: "Sửa lỗi", author: { key: "JIRAUSER10101", name: "mai.jira" }, startedAt: "2026-12-11T02:00:00.000Z", timeSpentSeconds: 60, comment: "Ghi chú worklog riêng" };
  it("ok: số ticket, số worklog Jira trả, số worklog của mình", () => {
    expect(jiraLine.worklogRead(7, 1, { kind: "ok", issues: 2, worklogs: [W, W, W], requests: 3 }, 412.6, 2)).toBe(
      "[jira] WORKLOG_READ by=7 days=1 result=ok requests=3 ms=413 issues=2 worklogs=3 mine=2",
    );
  });

  it.each([
    [{ kind: "unauthorized", requests: 2 }, "result=unauthorized requests=2"],
    [{ kind: "forbidden", requests: 1 }, "result=forbidden requests=1"],
    [{ kind: "redirect", status: 302, requests: 1 }, "result=redirect status=302 requests=1"],
    [{ kind: "http", status: 429, requests: 4 }, "result=http status=429 requests=4"],
    [{ kind: "not_jira", requests: 1 }, "result=not_jira requests=1"],
    [{ kind: "too_large", requests: 2 }, "result=too_large requests=2"],
    [{ kind: "too_many_issues", requests: 1 }, "result=too_many_issues requests=1"],
    [{ kind: "too_many_worklogs", requests: 6 }, "result=too_many_worklogs requests=6"],
    [{ kind: "incomplete", requests: 3 }, "result=incomplete requests=3"],
    [{ kind: "unreachable", reason: "timeout", requests: 9 }, "result=unreachable cause=timeout requests=9"],
  ] as const)("%j → %s", (read, part) => {
    expect(jiraLine.worklogRead(3, 31, read, 0, 0)).toBe(`[jira] WORKLOG_READ by=3 days=31 ${part} ms=0`);
  });

  it("không chứa ngày, khoá ticket, summary, tác giả, chữ của comment (113)", () => {
    const line = jiraLine.worklogRead(7, 1, { kind: "ok", issues: 1, worklogs: [W], requests: 2 }, 5, 1);
    expect(line).not.toMatch(/ABC-1|Sửa lỗi|JIRAUSER|mai\.jira|2026|Ghi chú/);
  });
});

describe("jiraLine.reminderCount (092 D-9, AC-14)", () => {
  it.each([
    [["ok", 2, 412.6, 40] as const, "[jira] REMINDER_COUNT by=7 result=ok reads=2 ms=413 days=40"],
    [["empty", 0, 0, undefined] as const, "[jira] REMINDER_COUNT by=7 result=empty reads=0 ms=0"],
    [["too_many_issues", 1, 1200, undefined] as const, "[jira] REMINDER_COUNT by=7 result=too_many_issues reads=1 ms=1200"],
    [["unreachable", 2, -3, undefined] as const, "[jira] REMINDER_COUNT by=7 result=unreachable reads=2 ms=0"],
  ])("%j → %s", ([result, reads, ms, days], want) => {
    expect(jiraLine.reminderCount(7, result, reads, ms, days)).toBe(want);
  });
});

describe("jiraLine.issueCheck, worklogWrite (096 D-11, AC-12)", () => {
  it("ISSUE_CHECK: số ticket, kết quả, ms làm tròn", () => {
    expect(jiraLine.issueCheck(7, 4, "ok", 12.6)).toBe("[jira] ISSUE_CHECK by=7 tickets=4 result=ok ms=13");
    expect(jiraLine.issueCheck(7, 1, "unreachable", -1)).toBe("[jira] ISSUE_CHECK by=7 tickets=1 result=unreachable ms=0");
  });

  it.each([
    [{ kind: "created", worklog: { id: "700001", startedAt: "2026-12-11T02:00:00.000Z", author: { key: "mai.k", name: "mai.jira" }, timeSpentSeconds: 60 } }, "[jira] WORKLOG_WRITE by=7 result=created ms=5"],
    [{ kind: "rejected", status: 400, messages: ["Ticket SM-1 đang ở kỳ đã khoá"] }, "[jira] WORKLOG_WRITE by=7 result=rejected status=400 ms=5"],
    [{ kind: "forbidden", messages: ["x"] }, "[jira] WORKLOG_WRITE by=7 result=forbidden ms=5"],
    [{ kind: "http", status: 502, messages: [] }, "[jira] WORKLOG_WRITE by=7 result=http status=502 ms=5"],
    [{ kind: "redirect", status: 302 }, "[jira] WORKLOG_WRITE by=7 result=redirect status=302 ms=5"],
    [{ kind: "unreachable", reason: "timeout" }, "[jira] WORKLOG_WRITE by=7 result=unreachable reason=timeout ms=5"],
  ] as const)("WORKLOG_WRITE %j: chỉ kind và mã, không worklog id, tác giả, câu lỗi", (write, want) => {
    const line = jiraLine.worklogWrite(7, write, 5);
    expect(line).toBe(want);
    expect(line).not.toMatch(/700001|mai\.|SM-1|khoá/);
  });
});

describe("dòng [jira] của Jira Cloud (102 D-9, AC-10)", () => {
  it("FLAVOR_SET: người đặt và loại", () => {
    expect(jiraLine.flavorSet(3, "cloud")).toBe("[jira] FLAVOR_SET by=3 flavor=cloud");
    expect(jiraLine.flavorSet(3, "server")).toBe("[jira] FLAVOR_SET by=3 flavor=server");
  });

  it("Server giữ nguyên byte; Cloud thêm hậu tố flavor=cloud ở PAT_SAVED, PAT_SAVE_REFUSED, PAT_CHECK; relinked", () => {
    expect(jiraLine.patSaved(7, "created", "server")).toBe("[jira] PAT_SAVED by=7 link=created");
    expect(jiraLine.patSaved(7, "created", "cloud")).toBe("[jira] PAT_SAVED by=7 link=created flavor=cloud");
    expect(jiraLine.patSaved(7, "relinked", "cloud")).toBe("[jira] PAT_SAVED by=7 link=relinked flavor=cloud");
    expect(jiraLine.patSaved(7, "relinked", "server")).toBe("[jira] PAT_SAVED by=7 link=relinked");
    expect(jiraLine.patSaveRefused(7, "invalid_email", { flavor: "cloud" })).toBe("[jira] PAT_SAVE_REFUSED by=7 reason=invalid_email flavor=cloud");
    expect(jiraLine.patSaveRefused(7, "http", { status: 503, flavor: "cloud" })).toBe("[jira] PAT_SAVE_REFUSED by=7 reason=http status=503 flavor=cloud");
    expect(jiraLine.patSaveRefused(7, "flavor_mismatch", { flavor: "server" })).toBe("[jira] PAT_SAVE_REFUSED by=7 reason=flavor_mismatch");
    expect(jiraLine.patCheck(7, "unreachable", { cause: "dns", flavor: "cloud" })).toBe("[jira] PAT_CHECK by=7 result=unreachable cause=dns flavor=cloud");
    expect(jiraLine.patCheck(7, "ok", { flavor: "server" })).toBe("[jira] PAT_CHECK by=7 result=ok");
  });
});

describe("jiraLine.ruleTicketCheck (093b D-7, AC-15)", () => {
  it("TICKET_TITLES (201): chỉ số đếm và mã", () => {
    const c = { tickets: 3, read: 2, ok: 1, notFound: 1, forbidden: 0 };
    expect(jiraLine.ticketTitles(7, c, "http", 12.6)).toBe("[jira] TICKET_TITLES by=7 tickets=3 read=2 ok=1 notFound=1 forbidden=0 result=http ms=13");
  });

  it("RULE_TICKET_CHECK: số khoá, số lần đọc, số đếm theo trạng thái, kết quả, ms làm tròn; chỉ số và mã", () => {
    const c = { tickets: 53, read: 50, ok: 48, notFound: 1, forbidden: 1, skipped: 3 };
    expect(jiraLine.ruleTicketCheck(7, c, "ok", 12.6)).toBe("[jira] RULE_TICKET_CHECK by=7 tickets=53 read=50 ok=48 notFound=1 forbidden=1 skipped=3 result=ok ms=13");
    const stopped = jiraLine.ruleTicketCheck(7, { tickets: 3, read: 1, ok: 0, notFound: 0, forbidden: 0, skipped: 0 }, "unauthorized", -1);
    expect(stopped).toBe("[jira] RULE_TICKET_CHECK by=7 tickets=3 read=1 ok=0 notFound=0 forbidden=0 skipped=0 result=unauthorized ms=0");
    expect(stopped.replace(/=[^ ]+/g, "=<v>")).toBe("[jira] RULE_TICKET_CHECK by=<v> tickets=<v> read=<v> ok=<v> notFound=<v> forbidden=<v> skipped=<v> result=<v> ms=<v>");
  });
});
