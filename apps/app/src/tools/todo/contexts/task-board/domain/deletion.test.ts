import { describe, expect, it } from "vitest";
import { byPosition } from "./position.ts";
import { deletionDecision } from "./deletion.ts";

describe("146 deletionDecision (AC-15)", () => {
  const t1 = "2026-12-23T03:00:00.000Z";
  const t2 = "2026-12-23T04:00:00.000Z";

  it("xoá lần đầu lấy giờ hiện tại, xoá lặp lại giữ mốc đầu", () => {
    expect(deletionDecision(null, true, t1)).toEqual({ changed: true, deletedAt: t1 });
    expect(deletionDecision(t1, true, t2)).toEqual({ changed: false, deletedAt: t1 });
  });
  it("khôi phục về null; khôi phục thứ chưa xoá không đổi gì", () => {
    expect(deletionDecision(t1, false, t2)).toEqual({ changed: true, deletedAt: null });
    expect(deletionDecision(null, false, t2)).toEqual({ changed: false, deletedAt: null });
  });
});

describe("146 byPosition", () => {
  it("theo (position, id)", () => {
    const rows = [{ id: 1, position: 5 }, { id: 3, position: 2 }, { id: 2, position: 2 }];
    expect([...rows].sort(byPosition).map((r) => r.id)).toEqual([2, 3, 1]);
  });
});
