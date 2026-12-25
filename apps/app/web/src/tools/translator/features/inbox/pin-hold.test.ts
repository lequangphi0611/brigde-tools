import { describe, expect, it } from "vitest";
import { applyHeldPins, holdPin } from "./pin-hold.ts";

const row = (id: string, day: number, pinned = false) => ({ id, ghUpdatedAt: `2026-12-${String(day).padStart(2, "0")}T00:00:00Z`, pinned });
const ids = (rows: readonly { id: string }[]) => rows.map((r) => r.id);

describe("giữ chỗ dòng vừa ghim trong panel (192)", () => {
  it("ghim: dòng ở lại đúng chỗ theo ngày, cờ ghim theo server", () => {
    const held = holdPin([], "C", false, ["P"]);
    const out = applyHeldPins({ issues: [row("A", 9), row("B", 8), row("D", 6)], pinned: [row("C", 7, true), row("P", 1, true)] }, held);
    expect(ids(out.issues)).toEqual(["A", "B", "C", "D"]);
    expect(ids(out.pinned)).toEqual(["P"]);
    expect(out.issues[2]?.pinned).toBe(true);
  });
  it("dòng cũ nhất ở lại cuối danh sách", () => {
    expect(ids(applyHeldPins({ issues: [row("A", 9)], pinned: [row("Z", 1, true)] }, holdPin([], "Z", false, [])).issues)).toEqual(["A", "Z"]);
  });
  it("bỏ ghim: dòng ở lại vị trí cũ trong khối Đã ghim", () => {
    const held = holdPin([], "Q", true, ["P", "Q", "R"]);
    const out = applyHeldPins({ issues: [row("A", 9), row("Q", 5)], pinned: [row("P", 1, true), row("R", 2, true)] }, held);
    expect(ids(out.pinned)).toEqual(["P", "Q", "R"]);
    expect(ids(out.issues)).toEqual(["A"]);
  });
  it("ghim rồi bỏ ghim, hoặc dòng không còn: không đổi gì", () => {
    const held = holdPin(holdPin([], "B", false, []), "B", true, ["B"]);
    expect(held).toHaveLength(1);
    expect(ids(applyHeldPins({ issues: [row("A", 9), row("B", 8)], pinned: [] }, held).issues)).toEqual(["A", "B"]);
    expect(ids(applyHeldPins({ issues: [row("A", 9)], pinned: [] }, held).issues)).toEqual(["A"]);
  });
});
