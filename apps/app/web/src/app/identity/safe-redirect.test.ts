import { describe, expect, it } from "vitest";
import { safeRedirect } from "./safe-redirect.ts";

describe("safeRedirect (AC-18)", () => {
  it("giữ đường tương đối cùng gốc, kể cả search", () => {
    expect(safeRedirect("/issues/I_A")).toBe("/issues/I_A");
    expect(safeRedirect("/backlog?state=all")).toBe("/backlog?state=all");
    expect(safeRedirect("/?q=%E8%AA%B2")).toBe("/?q=%E8%AA%B2");
  });

  it("đường lạ hoặc nguy hiểm về /", () => {
    for (const bad of [null, undefined, "", "issues", "//evil.example", "/\\evil.example", "/\t/evil.example", "/\n/evil.example", "/ /evil.example", "http://evil.example/", "/login", "/login?redirect=/", "/setup", "/change-password", "/change-password?redirect=/backlog"]) {
      expect(safeRedirect(bad)).toBe("/");
    }
  });
});
