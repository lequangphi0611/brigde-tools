import { describe, expect, it } from "vitest";
import {
  accessOf,
  checkToolGrants,
  decideRouteAccess,
  projectScopeOf,
  type GrantableTool,
  type RouteForAccess,
  type UserAccess,
} from "./tool-access.ts";

const full: UserAccess = { kind: "full" };
const memberWith = (projects: string[]): UserAccess => ({ kind: "granted", tools: [{ tool: "translator", projects }] });
const memberNone: UserAccess = { kind: "granted", tools: [] };
const levels = ["read", "self", "scoped", "write"] as const;

describe("030 AC-1 decideRouteAccess", () => {
  it("full: mọi tổ hợp → allow", () => {
    for (const tool of ["app", "admin", "translator"]) {
      for (const access of levels) {
        for (const adminOnly of [false, true]) {
          if (adminOnly && access !== "read") continue;
          expect(decideRouteAccess(full, { tool, access, adminOnly, system: tool === "admin" })).toBe("allow");
        }
      }
    }
  });

  it("member có translator", () => {
    const m = memberWith(["org:fake/1"]);
    const d = (r: RouteForAccess) => decideRouteAccess(m, r);
    expect(d({ tool: "app", access: "read" })).toBe("allow");
    expect(d({ tool: "app", access: "self" })).toBe("allow");
    expect(d({ tool: "app", access: "write" })).toBe("forbidden");
    for (const access of levels) expect(d({ tool: "admin", access, system: true })).toBe("forbidden");
    expect(d({ tool: "translator", access: "read" })).toBe("allow");
    expect(d({ tool: "translator", access: "read", adminOnly: true })).toBe("forbidden");
    expect(d({ tool: "translator", access: "self" })).toBe("allow");
    expect(d({ tool: "translator", access: "write" })).toBe("forbidden");
  });

  it("116 AC-15 mức scoped: full → allow; member có tool → allow; member không tool → forbidden", () => {
    expect(decideRouteAccess(full, { tool: "translator", access: "scoped" })).toBe("allow");
    expect(decideRouteAccess(memberWith(["org:fake/2"]), { tool: "translator", access: "scoped" })).toBe("allow");
    expect(decideRouteAccess(memberWith([]), { tool: "translator", access: "scoped" })).toBe("allow");
    expect(decideRouteAccess(memberNone, { tool: "translator", access: "scoped" })).toBe("forbidden");
    expect(decideRouteAccess({ kind: "granted", tools: [{ tool: "worklog-assistant", projects: null }] }, { tool: "translator", access: "scoped" })).toBe("forbidden");
  });

  it("member không tool: app read/self allow; mọi route translator forbidden", () => {
    expect(decideRouteAccess(memberNone, { tool: "app", access: "read" })).toBe("allow");
    expect(decideRouteAccess(memberNone, { tool: "app", access: "self" })).toBe("allow");
    for (const access of levels) expect(decideRouteAccess(memberNone, { tool: "translator", access })).toBe("forbidden");
  });

  it("route app + adminOnly: member forbidden, full allow", () => {
    const route: RouteForAccess = { tool: "app", access: "read", adminOnly: true };
    expect(decideRouteAccess(memberNone, route)).toBe("forbidden");
    expect(decideRouteAccess(memberWith(["org:fake/1"]), route)).toBe("forbidden");
    expect(decideRouteAccess(full, route)).toBe("allow");
  });

  it("projects rỗng không ảnh hưởng quyết định route", () => {
    for (const access of levels) {
      expect(decideRouteAccess(memberWith([]), { tool: "translator", access })).toBe(decideRouteAccess(memberWith(["org:fake/1"]), { tool: "translator", access }));
    }
  });
});

describe("030 AC-2 accessOf, projectScopeOf", () => {
  it("accessOf", () => {
    expect(accessOf("admin", [{ tool: "translator", projects: ["a"] }])).toEqual({ kind: "full" });
    expect(accessOf("member", [])).toEqual({ kind: "granted", tools: [] });
  });

  it("projectScopeOf", () => {
    expect(projectScopeOf(full, "translator")).toEqual({ kind: "all" });
    expect(projectScopeOf(memberWith(["org:fake/2", "org:fake/1"]), "translator")).toEqual({ kind: "only", projectIds: new Set(["org:fake/1", "org:fake/2"]) });
    expect(projectScopeOf(memberWith([]), "translator")).toEqual({ kind: "only", projectIds: new Set() });
    expect(projectScopeOf(memberNone, "translator")).toBeNull();
  });
});

describe("030 AC-3 checkToolGrants", () => {
  const catalog: GrantableTool[] = [
    { id: "translator", scope: "project" },
    { id: "x-none", scope: "none" },
  ];
  const err = (grants: Parameters<typeof checkToolGrants>[0]) => {
    const r = checkToolGrants(grants, catalog);
    return r.ok ? "ok" : r.error;
  };

  it("hợp lệ: chuẩn hoá, rỗng, projects rỗng, tool none", () => {
    expect(checkToolGrants([{ tool: "translator", projects: ["org:fake/1", "org:fake/1", "org:a/2"] }], catalog)).toEqual({
      ok: true,
      grants: [{ tool: "translator", projects: ["org:a/2", "org:fake/1"] }],
    });
    expect(checkToolGrants([], catalog)).toEqual({ ok: true, grants: [] });
    expect(err([{ tool: "translator", projects: [] }])).toBe("ok");
    expect(checkToolGrants([{ tool: "x-none" }], catalog)).toEqual({ ok: true, grants: [{ tool: "x-none", projects: null }] });
  });

  it("lỗi", () => {
    expect(err([{ tool: "translator" }])).toBe("projects_required");
    expect(err([{ tool: "x-none", projects: ["p"] }])).toBe("projects_not_allowed");
    for (const tool of ["app", "admin", "khong-co"]) expect(err([{ tool, projects: [] }])).toBe("tool_not_grantable");
    expect(err([{ tool: "translator", projects: [] }, { tool: "translator", projects: [] }])).toBe("duplicate_tool");
    expect(err([{ tool: "translator", projects: [""] }])).toBe("invalid_project");
    expect(err([{ tool: "translator", projects: ["x".repeat(201)] }])).toBe("invalid_project");
    expect(err([{ tool: "translator", projects: ["x".repeat(200)] }])).toBe("ok");
  });
});
