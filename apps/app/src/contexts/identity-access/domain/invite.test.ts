import { describe, expect, it } from "vitest";
import { checkInviteTemplate, expiresAtOf, inviteStatusAt, signupDecision, stopDecision } from "./invite.ts";
import type { GrantableTool } from "./tool-access.ts";

const catalog: GrantableTool[] = [
  { id: "translator", scope: "project" },
  { id: "x-none", scope: "none" },
];
const projectsOf = (tool: string): string[] => (tool === "translator" ? ["org:fake/1", "org:fake/2"] : []);

describe("058 AC-1 checkInviteTemplate", () => {
  it("rỗng → invite_needs_tool", () => {
    expect(checkInviteTemplate([], catalog, projectsOf)).toEqual({ ok: false, error: "invite_needs_tool" });
  });
  it("chuẩn hoá project", () => {
    expect(checkInviteTemplate([{ tool: "translator", projects: ["org:fake/2", "org:fake/1", "org:fake/1"] }], catalog, projectsOf)).toEqual({
      ok: true,
      grants: [{ tool: "translator", projects: ["org:fake/1", "org:fake/2"] }],
    });
  });
  it("project rỗng / thiếu / không tồn tại", () => {
    expect(checkInviteTemplate([{ tool: "translator", projects: [] }], catalog, projectsOf)).toEqual({ ok: false, error: "invite_needs_project" });
    expect(checkInviteTemplate([{ tool: "translator" }], catalog, projectsOf)).toEqual({ ok: false, error: "projects_required" });
    expect(checkInviteTemplate([{ tool: "translator", projects: ["org:fake/9"] }], catalog, projectsOf)).toEqual({ ok: false, error: "project_not_found" });
  });
  it("tool không cấp được", () => {
    for (const tool of ["admin", "app", "khong-co"]) {
      expect(checkInviteTemplate([{ tool, projects: [] }], catalog, projectsOf)).toEqual({ ok: false, error: "tool_not_grantable" });
    }
  });
  it("trùng tool, tool scope none", () => {
    expect(checkInviteTemplate([{ tool: "translator", projects: ["org:fake/1"] }, { tool: "translator", projects: ["org:fake/2"] }], catalog, projectsOf)).toEqual({ ok: false, error: "duplicate_tool" });
    expect(checkInviteTemplate([{ tool: "x-none", projects: ["p"] }], catalog, projectsOf)).toEqual({ ok: false, error: "projects_not_allowed" });
    expect(checkInviteTemplate([{ tool: "x-none" }], catalog, projectsOf)).toEqual({ ok: true, grants: [{ tool: "x-none", projects: null }] });
  });
});

describe("058 AC-2 hạn dùng, trạng thái, dừng mời", () => {
  const T0 = "2026-12-10T01:00:00.000Z";
  it("expiresAtOf", () => {
    expect(expiresAtOf(T0, 7)).toBe("2026-12-17T01:00:00.000Z");
    expect(expiresAtOf(T0, null)).toBeNull();
  });
  it("inviteStatusAt", () => {
    const inv = { expiresAt: "2026-12-17T01:00:00.000Z", stoppedAt: null };
    expect(inviteStatusAt(inv, "2026-12-17T00:59:59.999Z")).toBe("active");
    expect(inviteStatusAt(inv, "2026-12-17T01:00:00.000Z")).toBe("expired");
    expect(inviteStatusAt({ expiresAt: null, stoppedAt: null }, "2099-01-01T00:00:00.000Z")).toBe("active");
    expect(inviteStatusAt({ ...inv, stoppedAt: T0 }, "2030-01-01T00:00:00.000Z")).toBe("stopped");
  });
  it("stopDecision", () => {
    const inv = { expiresAt: "2026-12-17T01:00:00.000Z", stoppedAt: null };
    expect(stopDecision(inv, T0)).toEqual({ ok: true });
    expect(stopDecision({ ...inv, stoppedAt: T0 }, T0)).toEqual({ ok: false, error: "invite_not_active" });
    expect(stopDecision(inv, "2026-12-18T00:00:00.000Z")).toEqual({ ok: false, error: "invite_not_active" });
  });
});

describe("059 AC-1 signupDecision", () => {
  const inv = { expiresAt: "2026-12-17T01:00:00.000Z", stoppedAt: null };
  const unavailable = (reason: string) => ({ ok: false, error: "invite_unavailable", reason });
  it("còn hạn → ok; đúng hạn → expired; đã dừng → stopped; null → unknown", () => {
    expect(signupDecision(inv, "2026-12-17T00:59:59.999Z")).toEqual({ ok: true });
    expect(signupDecision(inv, "2026-12-17T01:00:00.000Z")).toEqual(unavailable("expired"));
    expect(signupDecision({ ...inv, stoppedAt: "2026-12-10T01:00:00.000Z" }, "2026-12-10T02:00:00.000Z")).toEqual(unavailable("stopped"));
    expect(signupDecision(null, "2026-12-10T01:00:00.000Z")).toEqual(unavailable("unknown"));
  });
  it("không hạn, chưa dừng → ok kể cả năm 2099", () => {
    expect(signupDecision({ expiresAt: null, stoppedAt: null }, "2099-01-01T00:00:00.000Z")).toEqual({ ok: true });
  });
});
