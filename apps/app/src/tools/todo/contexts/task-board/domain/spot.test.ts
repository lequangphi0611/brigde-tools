import { describe, expect, it } from "vitest";
import { boardRight, childStart, clearSpot, isSpot, spotsForMissing } from "./spot.ts";
import { SPOT_CASES } from "./spot-cases.ts";

describe("159 toạ độ", () => {
  it("số nguyên từ 0 tới 20000", () => {
    for (const ok of [{ x: 0, y: 0 }, { x: 20000, y: 20000 }]) expect(isSpot(ok)).toBe(true);
    for (const bad of [{ x: -1, y: 0 }, { x: 0, y: 20001 }, { x: 1.5, y: 0 }, { x: 0, y: Number.NaN }, { x: Infinity, y: 0 }]) expect(isSpot(bad)).toBe(false);
  });
});

describe("159 AC-6 chọn chỗ: bảng ca mẫu", () => {
  it("đủ 9 ca", () => expect(SPOT_CASES).toHaveLength(9));

  it.each(SPOT_CASES)("$name", ({ from, right, clearance, others, expected }) => {
    const start = from.kind === "child" ? childStart(from.parent, right) : from.corner;
    expect(clearSpot(start, clearance, others)).toEqual(expected);
  });

  it("sticky vướng: lệch ngang dưới 280px; chạm đúng 280px thì không", () => {
    const others = [{ spot: { x: 280, y: 0 }, clearance: 48 }];
    expect(clearSpot({ x: 0, y: 0 }, 67, others)).toEqual({ x: 0, y: 0 });
    expect(clearSpot({ x: 1, y: 0 }, 67, others)).toEqual({ x: 1, y: 48 });
  });

  it("không quá 20000, và vẫn dừng khi đã chạm trần", () => {
    expect(clearSpot({ x: 0, y: 19990 }, 67, [{ spot: { x: 0, y: 19990 }, clearance: 67 }])).toEqual({ x: 0, y: 20000 });
  });

  it("mép phải của bảng: số lớn hơn giữa 576 và mép phải xa nhất", () => {
    expect(boardRight([])).toBe(576);
    expect(boardRight([{ x: 0, y: 0 }, { x: 900, y: 10 }])).toBe(1180);
  });
});

describe("159 AC-11 server cấp chỗ cho sticky còn thiếu", () => {
  const topic = (id: number, spot: { x: number; y: number } | null = null) => ({ id, parent: null, spot });
  const child = (id: number, taskId: number, spot: { x: number; y: number } | null = null) => ({ id, parent: { id: taskId }, spot });
  /** Việc `n * 10` nằm trong sticky `n`. */
  const stickyOfTask = new Map([1, 2, 3, 4].map((id) => [id * 10, id]));

  it("không thiếu cái nào → rỗng", () => {
    expect(spotsForMissing([topic(1, { x: 0, y: 0 })], stickyOfTask)).toEqual([]);
    expect(spotsForMissing([], stickyOfTask)).toEqual([]);
  });

  it("chủ đề bắt đầu từ (0,0), sticky con cạnh sticky chứa việc gốc", () => {
    expect(spotsForMissing([topic(1, { x: 0, y: 0 }), topic(2)], stickyOfTask)).toEqual([{ stickyId: 2, spot: { x: 0, y: 67 } }]);
    expect(spotsForMissing([topic(1, { x: 0, y: 0 }), topic(2, { x: 0, y: 67 }), child(3, 10)], stickyOfTask)).toEqual([{ stickyId: 3, spot: { x: 296, y: 48 } }]);
  });

  it("sticky chứa việc gốc được cấp trước, dù sticky con đứng trước trong danh sách; sticky con cũng tính là vướng", () => {
    expect(spotsForMissing([child(3, 20), child(2, 10), topic(1), child(4, 11)], new Map([...stickyOfTask, [11, 1]]))).toEqual([
      { stickyId: 1, spot: { x: 0, y: 0 } },
      { stickyId: 2, spot: { x: 296, y: 48 } },
      { stickyId: 4, spot: { x: 296, y: 138 } },
      { stickyId: 3, spot: { x: 0, y: 96 } },
    ]);
  });
});
