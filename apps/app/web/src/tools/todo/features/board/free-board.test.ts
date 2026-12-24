import { describe, expect, it } from "vitest";
import { boardRight, childStart, clampSpot, clearanceOfBar, clearSpot, drawnSpots, layoutAction, moveTargets, passedThreshold, stackOrder, type Obstacle } from "./free-board.ts";

/**
 * Bảng ca mẫu "Chọn chỗ" (159), chép từ `apps/app/src/tools/todo/contexts/task-board/domain/spot-cases.ts` (web không import server).
 * Đổi một nơi thì đổi cả hai.
 */
interface SpotCase {
  readonly name: string;
  readonly from: { readonly kind: "child"; readonly parent: { readonly x: number; readonly y: number } } | { readonly kind: "view"; readonly corner: { readonly x: number; readonly y: number } };
  /** `R`: mép phải của bảng. */
  readonly right: number;
  readonly clearance: number;
  readonly others: readonly Obstacle[];
  readonly expected: { readonly x: number; readonly y: number };
}

const at = (x: number, y: number, clearance = 48) => ({ spot: { x, y }, clearance });
const childOf = (x: number, y: number) => ({ kind: "child", parent: { x, y } }) as const;
const view = { kind: "view", corner: { x: 0, y: 0 } } as const;

const SPOT_CASES: readonly SpotCase[] = [
  { name: "sticky con của S(0,0), N(296,0) dải một dòng", from: childOf(0, 0), right: 961, clearance: 90, others: [at(0, 0), at(296, 0)], expected: { x: 296, y: 48 } },
  { name: "N dải hai dòng", from: childOf(0, 0), right: 961, clearance: 90, others: [at(0, 0), at(296, 0, 67)], expected: { x: 296, y: 67 } },
  { name: "đã có một sticky con ở (296,48)", from: childOf(0, 0), right: 961, clearance: 90, others: [at(0, 0), at(296, 0), at(296, 48, 66)], expected: { x: 296, y: 114 } },
  { name: "thêm sticky hàng dưới ở (296,142)", from: childOf(0, 0), right: 961, clearance: 90, others: [at(0, 0), at(296, 0), at(296, 48, 66), at(296, 142)], expected: { x: 296, y: 190 } },
  { name: "S ở cột cuối: sang bên trái", from: childOf(592, 0), right: 961, clearance: 90, others: [at(592, 0), at(296, 0)], expected: { x: 296, y: 48 } },
  { name: "hai bên đều không đủ: sát mép phải", from: childOf(150, 0), right: 581, clearance: 90, others: [at(150, 0)], expected: { x: 301, y: 48 } },
  { name: "form, có một sticky ở góc", from: view, right: 961, clearance: 67, others: [at(0, 0)], expected: { x: 0, y: 48 } },
  { name: "form, thêm sticky ở (0,48) và (0,142)", from: view, right: 961, clearance: 67, others: [at(0, 0), at(0, 48), at(0, 142)], expected: { x: 0, y: 190 } },
  { name: "form, bảng trống", from: view, right: 961, clearance: 67, others: [], expected: { x: 0, y: 0 } },
];

describe("chọn chỗ (159 AC-6)", () => {
  it.each(SPOT_CASES)("$name", ({ from, right, clearance, others, expected }) => {
    const start = from.kind === "view" ? from.corner : childStart(from.parent, right);
    expect(clearSpot(start, clearance, others)).toEqual(expected);
  });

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
