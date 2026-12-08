import { describe, expect, it } from "vitest";
import { baselineWrite } from "./baseline-write.ts";

describe("baselineWrite (013a AC-14)", () => {
  const stored = { ghUpdatedAt: "2026-11-20T10:00:00Z" };
  it("chưa có issue → insert_mark", () => {
    expect(baselineWrite(undefined, false)).toBe("insert_mark");
    expect(baselineWrite(undefined, true)).toBe("insert_mark");
  });
  it("đã có, project khác giữ mốc → membership_only", () => {
    expect(baselineWrite(stored, true)).toBe("membership_only");
  });
  it("đã có, không ai giữ mốc → advance_mark", () => {
    expect(baselineWrite(stored, false)).toBe("advance_mark");
  });
});
