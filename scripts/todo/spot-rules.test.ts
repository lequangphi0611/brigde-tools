import { describe, expect, it } from "vitest";
import { SPOT_CASES, type SpotCase } from "../../apps/app/src/tools/todo/contexts/task-board/domain/spot-cases.ts";
import * as server from "../../apps/app/src/tools/todo/contexts/task-board/domain/spot.ts";
import * as web from "../../apps/app/web/src/tools/todo/features/board/free-board.ts";

/** Web không import được server, nên công thức "Chọn chỗ" (159, ADR-0064) viết hai nơi: test này chạy cả hai trên cùng đầu vào. */
const formulas = [
  ["server", server],
  ["web", web],
] as const;

const at = (x: number, y: number, clearance = 48) => ({ spot: { x, y }, clearance });
const childOf = (x: number, y: number) => ({ kind: "child", parent: { x, y } }) as const;
const viewAt = (x: number, y: number) => ({ kind: "view", corner: { x, y } }) as const;

/** Ca đúng biên, ngoài bảng ca mẫu của spec. */
const EDGE_CASES: readonly SpotCase[] = [
  { name: "lệch ngang đúng một bề ngang thì không vướng", from: viewAt(280, 0), right: 961, clearance: 67, others: [at(0, 0)], expected: { x: 280, y: 0 } },
  { name: "lệch ngang thiếu 1px thì vướng", from: viewAt(279, 0), right: 961, clearance: 67, others: [at(0, 0)], expected: { x: 279, y: 48 } },
  { name: "bắt đầu ngay dưới dải tên", from: viewAt(0, 48), right: 961, clearance: 67, others: [at(0, 0)], expected: { x: 0, y: 48 } },
  { name: "dải tên mình chạm vừa mép sticky dưới", from: viewAt(0, 0), right: 961, clearance: 67, others: [at(0, 67)], expected: { x: 0, y: 0 } },
  { name: "dải tên mình lấn sticky dưới 1px", from: viewAt(0, 0), right: 961, clearance: 67, others: [at(0, 66)], expected: { x: 0, y: 114 } },
  { name: "bên phải vừa khít", from: childOf(0, 0), right: 576, clearance: 90, others: [], expected: { x: 296, y: 48 } },
  { name: "bên phải thiếu 1px, bên trái vừa khít", from: childOf(296, 0), right: 871, clearance: 90, others: [], expected: { x: 0, y: 48 } },
  { name: "sticky con ở đáy bảng", from: childOf(0, 20_000), right: 961, clearance: 90, others: [], expected: { x: 296, y: 20_000 } },
  { name: "đi xuống không quá trần", from: viewAt(0, 19_990), right: 961, clearance: 67, others: [at(0, 19_980)], expected: { x: 0, y: 20_000 } },
  { name: "điểm bắt đầu vượt trần", from: viewAt(20_300, 25_000), right: 961, clearance: 67, others: [], expected: { x: 20_000, y: 20_000 } },
];

describe.each(formulas)("chọn chỗ, công thức %s (159 AC-6)", (_side, formula) => {
  it.each([...SPOT_CASES, ...EDGE_CASES])("$name", ({ from, right, clearance, others, expected }) => {
    const start = from.kind === "view" ? from.corner : formula.childStart(from.parent, right);
    expect(formula.clearSpot(start, clearance, others)).toEqual(expected);
  });
});

describe("công thức server và web khớp nhau", () => {
  it.each(["MAX_SPOT", "STICKY_WIDTH", "STICKY_GAP", "CHILD_DROP", "TOPIC_CLEARANCE", "CHILD_CLEARANCE"] as const)("hằng số %s", (name) => {
    expect(web[name]).toBe(server[name]);
  });

  it("đầu vào ngẫu nhiên có seed", () => {
    let seed = 159;
    /** Số nguyên 0..max, dãy cố định (Lehmer). */
    const int = (max: number): number => (seed = (seed * 48_271) % 2_147_483_647) % (max + 1);
    for (let run = 0; run < 500; run++) {
      // Nửa số lượt dồn sát trần.
      const base = run % 2 === 0 ? 0 : server.MAX_SPOT - 600;
      const spot = () => ({ x: base + int(600), y: base + int(600) });
      const others = Array.from({ length: int(12) }, () => ({ spot: spot(), clearance: 48 + int(60) }));
      const spots = others.map((o) => o.spot);
      const parent = spot();
      const start = spot();
      const clearance = 48 + int(60);
      const right = int(1800);
      const input = JSON.stringify({ others, parent, start, clearance, right });
      expect(web.childStart(parent, right), input).toEqual(server.childStart(parent, right));
      expect(web.clearSpot(start, clearance, others), input).toEqual(server.clearSpot(start, clearance, others));
      expect(web.boardRight(server.MIN_BOARD_RIGHT, spots), input).toBe(server.boardRight(spots));
    }
  });
});
