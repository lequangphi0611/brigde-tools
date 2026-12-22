import { describe, expect, it } from "vitest";
import { APP_TOOL, GRANTABLE_TOOLS, WHATS_NEW_TOOLS } from "./tool-catalog.ts";

describe("WHATS_NEW_TOOLS (122, AC-10)", () => {
  it("bằng app + id tool cấp được theo thứ tự, không chứa admin", () => {
    expect(WHATS_NEW_TOOLS).toEqual([APP_TOOL, ...GRANTABLE_TOOLS.map((t) => t.id)]);
    expect(WHATS_NEW_TOOLS[0]).toBe("app");
    expect(WHATS_NEW_TOOLS).not.toContain("admin");
  });
});
