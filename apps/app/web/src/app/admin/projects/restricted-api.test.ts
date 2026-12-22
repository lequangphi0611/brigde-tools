import { describe, expect, it } from "vitest";
import { restrictedResultOf } from "./api.ts";

describe("119 restrictedResultOf (PUT /api/projects/:seq/restricted)", () => {
  it("200 { seq, restricted } → ok", () => {
    expect(restrictedResultOf(200, { seq: 2, restricted: true })).toEqual({ kind: "ok", seq: 2, restricted: true });
  });
  it("404 project_not_found → mã riêng", () => {
    expect(restrictedResultOf(404, { error: "project_not_found" })).toEqual({ kind: "error", code: "project_not_found" });
  });
  it("mạng, 5xx, 400 invalid_input, hình lạ → unknown", () => {
    expect(restrictedResultOf(null, undefined)).toEqual({ kind: "error", code: "unknown" });
    expect(restrictedResultOf(500, undefined)).toEqual({ kind: "error", code: "unknown" });
    expect(restrictedResultOf(400, { error: "invalid_input" })).toEqual({ kind: "error", code: "unknown" });
    expect(restrictedResultOf(200, { seq: 2 })).toEqual({ kind: "error", code: "unknown" });
    expect(restrictedResultOf(404, {})).toEqual({ kind: "error", code: "unknown" });
  });
});
