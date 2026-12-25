import { describe, expect, it } from "vitest";
import { checkToolGrants } from "../contexts/identity-access/domain/tool-access.ts";
import { ADMIN_ONLY_TOOLS, APP_TOOL, GRANTABLE_TOOLS, isAdminOnlyTool, SYSTEM_TOOLS, WHATS_NEW_TOOLS } from "./tool-catalog.ts";

describe("WHATS_NEW_TOOLS (122, AC-10)", () => {
  it("bằng app + id tool cấp được theo thứ tự, không chứa admin", () => {
    expect(WHATS_NEW_TOOLS).toEqual([APP_TOOL, ...GRANTABLE_TOOLS.map((t) => t.id)]);
    expect(WHATS_NEW_TOOLS[0]).toBe("app");
    expect(WHATS_NEW_TOOLS).not.toContain("admin");
  });
});

describe("ADMIN_ONLY_TOOLS (173, AC-1)", () => {
  it("không trùng tool cấp được hay tool hệ thống; cấp cho member bị từ chối", () => {
    for (const tool of ADMIN_ONLY_TOOLS) {
      expect(GRANTABLE_TOOLS.map((t) => t.id)).not.toContain(tool);
      expect(SYSTEM_TOOLS).not.toContain(tool);
      expect(checkToolGrants([{ tool }], GRANTABLE_TOOLS)).toEqual({ ok: false, error: "tool_not_grantable" });
    }
  });

  it("isAdminOnlyTool: tool hệ thống và tool chỉ admin, không phải tool cấp được hay app", () => {
    expect([...SYSTEM_TOOLS, ...ADMIN_ONLY_TOOLS].every(isAdminOnlyTool)).toBe(true);
    expect([APP_TOOL, ...GRANTABLE_TOOLS.map((t) => t.id)].some(isAdminOnlyTool)).toBe(false);
  });
});
