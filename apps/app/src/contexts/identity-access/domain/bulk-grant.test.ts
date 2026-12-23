import { describe, expect, it } from "vitest";
import { checkGrantToAdd, grantAddition, grantTargetOutcome } from "./bulk-grant.ts";
import type { GrantableTool } from "./tool-access.ts";

const catalog: GrantableTool[] = [
  { id: "translator", scope: "project" },
  { id: "worklog-assistant", scope: "none" },
];
const projectsOf = (tool: string): string[] => (tool === "translator" ? ["org:fake/1", "org:fake/2"] : []);

describe("131 AC-6 checkGrantToAdd", () => {
  it("tool theo board: chuẩn hoá board", () => {
    expect(checkGrantToAdd({ tool: "translator", projects: ["org:fake/2", "org:fake/1", "org:fake/2"] }, catalog, projectsOf)).toEqual({
      ok: true,
      grant: { tool: "translator", projects: ["org:fake/1", "org:fake/2"] },
    });
  });
  it("tool theo board thiếu hoặc rỗng board → projects_required", () => {
    expect(checkGrantToAdd({ tool: "translator" }, catalog, projectsOf)).toEqual({ ok: false, error: "projects_required" });
    expect(checkGrantToAdd({ tool: "translator", projects: [] }, catalog, projectsOf)).toEqual({ ok: false, error: "projects_required" });
  });
  it("board không đang theo dõi → project_not_found; id hỏng → invalid_project", () => {
    expect(checkGrantToAdd({ tool: "translator", projects: ["org:fake/1", "org:fake/9"] }, catalog, projectsOf)).toEqual({ ok: false, error: "project_not_found" });
    expect(checkGrantToAdd({ tool: "translator", projects: [""] }, catalog, projectsOf)).toEqual({ ok: false, error: "invalid_project" });
  });
  it("tool không theo board", () => {
    expect(checkGrantToAdd({ tool: "worklog-assistant" }, catalog, projectsOf)).toEqual({ ok: true, grant: { tool: "worklog-assistant", projects: null } });
    expect(checkGrantToAdd({ tool: "worklog-assistant", projects: ["org:fake/1"] }, catalog, projectsOf)).toEqual({ ok: false, error: "projects_not_allowed" });
  });
  it("tool lạ hoặc hệ thống → tool_not_grantable", () => {
    expect(checkGrantToAdd({ tool: "admin" }, catalog, projectsOf)).toEqual({ ok: false, error: "tool_not_grantable" });
  });
});

describe("131 AC-3 grantTargetOutcome", () => {
  it("không có, admin (kể cả đang khoá), đang khoá, member", () => {
    expect(grantTargetOutcome(null)).toBe("not_found");
    expect(grantTargetOutcome({ role: "admin", lockedAt: null })).toBe("skipped_admin");
    expect(grantTargetOutcome({ role: "admin", lockedAt: "2026-12-10T00:00:00.000Z" })).toBe("skipped_admin");
    expect(grantTargetOutcome({ role: "member", lockedAt: "2026-12-10T00:00:00.000Z" })).toBe("skipped_locked");
    expect(grantTargetOutcome({ role: "member", lockedAt: null })).toBe("eligible");
  });
});

describe("131 AC-2 grantAddition", () => {
  const tr = { tool: "translator", projects: ["org:fake/1", "org:fake/2"] };
  const wl = { tool: "worklog-assistant", projects: null };
  it("chưa có tool → thêm tool kèm board", () => {
    expect(grantAddition(undefined, tr)).toEqual({ kind: "add", toolAdded: true, projects: ["org:fake/1", "org:fake/2"] });
    expect(grantAddition(undefined, wl)).toEqual({ kind: "add", toolAdded: true, projects: null });
  });
  it("có tool: chỉ thêm board còn thiếu", () => {
    expect(grantAddition({ tool: "translator", projects: ["org:fake/1", "org:fake/3"] }, tr)).toEqual({ kind: "add", toolAdded: false, projects: ["org:fake/2"] });
    expect(grantAddition({ tool: "translator", projects: ["org:fake/2", "org:fake/1"] }, tr)).toEqual({ kind: "unchanged" });
  });
  it("tool không theo board đã có → unchanged", () => {
    expect(grantAddition({ tool: "worklog-assistant", projects: [] }, wl)).toEqual({ kind: "unchanged" });
  });
});
