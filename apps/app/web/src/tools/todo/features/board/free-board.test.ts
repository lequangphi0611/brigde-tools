import { describe, expect, it } from "vitest";
import { boardRight, clampSpot, clearanceOfBar, drawnSpots, layoutAction, moveTargets, passedThreshold, stackOrder } from "./free-board.ts";

describe("chọn chỗ (159 AC-6)", () => {
  it("phải chừa tới đáy dải tên đo được thêm 2px, ít nhất 48px, số nguyên", () => {
    expect(clearanceOfBar(143, 100)).toBe(48);
    expect(clearanceOfBar(166, 100)).toBe(68);
    expect(clearanceOfBar(188.4, 100)).toBe(91);
  });

  it("sticky đã có toạ độ giữ nguyên, sticky thiếu không che dải tên của ai", () => {
    const spots = drawnSpots([
      { id: 1, spot: null, child: false },
      { id: 2, spot: { x: 0, y: 0 }, child: false },
      { id: 3, spot: null, child: true },
    ]);
    expect([...spots]).toEqual([
      [2, { x: 0, y: 0 }],
      [1, { x: 0, y: 67 }],
      [3, { x: 0, y: 134 }],
    ]);
  });
});

describe("mép phải của bảng (159 AC-3)", () => {
  it("số lớn hơn giữa bề ngang đang thấy và mép phải của sticky xa nhất", () => {
    expect(boardRight(961, [{ x: 0, y: 0 }])).toBe(961);
    expect(boardRight(961, [{ x: 0, y: 0 }, { x: 1400, y: 0 }])).toBe(1680);
    expect(boardRight(961, [])).toBe(961);
  });
});

describe("thứ tự chồng (159 AC-7)", () => {
  const items = [
    { id: 1, y: 100 },
    { id: 2, y: 0 },
    { id: 3, y: 100 },
  ];
  const top = (z: ReadonlyMap<number, number>) => [...z].sort((a, b) => a[1] - b[1]).map(([id]) => id);

  it("sticky thấp hơn nằm trên; ngang nhau thì cái sau nằm trên", () => {
    expect(top(stackOrder(items, null, null))).toEqual([2, 1, 3]);
  });

  it("sticky vừa chạm lên trên cùng, sticky đang kéo trên cả nó", () => {
    expect(top(stackOrder(items, 2, null))).toEqual([1, 3, 2]);
    expect(top(stackOrder(items, 2, 1))).toEqual([3, 2, 1]);
  });
});

describe("nút đổi kiểu bảng (159 AC-4, AC-5)", () => {
  it("ba nhãn theo kiểu bảng và việc đã có cách xếp hay chưa", () => {
    expect(layoutAction("grid", [null, null])).toBe("first");
    expect(layoutAction("grid", [null, { x: 0, y: 0 }])).toBe("saved");
    expect(layoutAction("free", [null])).toBe("tidy");
  });
});

describe("kéo (159 AC-2, AC-3)", () => {
  it("dưới 4px là bấm", () => {
    expect(passedThreshold(2, 2)).toBe(false);
    expect(passedThreshold(3.9, 0)).toBe(false);
    expect(passedThreshold(0, -4)).toBe(true);
    expect(passedThreshold(3, 3)).toBe(true);
  });

  it("chặn ở mép trái, mép trên, mép phải và trần toạ độ; số nguyên", () => {
    expect(clampSpot({ x: -20, y: -1 }, 681)).toEqual({ x: 0, y: 0 });
    expect(clampSpot({ x: 900, y: 100.4 }, 681)).toEqual({ x: 681, y: 100 });
    expect(clampSpot({ x: 10.6, y: 30_000 }, 681.5)).toEqual({ x: 11, y: 20_000 });
    expect(clampSpot({ x: 681.5, y: 0 }, 681.5)).toEqual({ x: 681, y: 0 });
  });

  it("mép phải không vượt trần toạ độ", () => {
    expect(clampSpot({ x: 30_000, y: 0 }, 25_000).x).toBe(20_000);
  });
});

describe("bốn nút dời (159 AC-5)", () => {
  it("mỗi lần 32px theo một hướng", () => {
    expect(moveTargets({ x: 96, y: 96 }, 681)).toEqual({ left: { x: 64, y: 96 }, right: { x: 128, y: 96 }, up: { x: 96, y: 64 }, down: { x: 96, y: 128 } });
  });

  it("gần mép thì dừng ở mép; đang ở mép thì không đi được", () => {
    expect(moveTargets({ x: 10, y: 20 }, 20)).toEqual({ left: { x: 0, y: 20 }, right: { x: 20, y: 20 }, up: { x: 10, y: 0 }, down: { x: 10, y: 52 } });
    expect(moveTargets({ x: 0, y: 0 }, 0)).toMatchObject({ left: null, right: null, up: null });
    expect(moveTargets({ x: 0, y: 20_000 }, 681).down).toBeNull();
  });
});
