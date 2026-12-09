import { describe, expect, it } from "vitest";
import { hasSidebar } from "./shell-layout.ts";

describe("059 hasSidebar", () => {
  it("không sidebar ở trang danh tính và /invite/*", () => {
    for (const p of ["/setup", "/login", "/change-password", "/invite/abc"]) expect(hasSidebar(p)).toBe(false);
    for (const p of ["/", "/inbox", "/admin/invites", "/invite"]) expect(hasSidebar(p)).toBe(true);
  });
});
