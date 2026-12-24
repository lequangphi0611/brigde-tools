import { describe, expect, it } from "vitest";
import { lineageOf, onBoardTree } from "./tree.ts";

const topic = (id: number, deletedAt: string | null = null) => ({ id, parent: null, deletedAt });
const child = (id: number, taskId: number, deletedAt: string | null = null) => ({ id, parent: { kind: "task" as const, id: taskId }, deletedAt });
const task = (id: number, stickyId: number, deletedAt: string | null = null) => ({ id, stickyId, deletedAt });
const idsOf = ({ stickies, tasks }: ReturnType<typeof onBoardTree<ReturnType<typeof topic> | ReturnType<typeof child>, ReturnType<typeof task>>>) => [stickies.map((s) => s.id), tasks.map((t) => t.id)];

describe("157 onBoardTree: phần còn trên bảng", () => {
  const stickies = [child(3, 20), topic(1), child(2, 10)];
  const tasks = [task(30, 3), task(10, 1), task(20, 2)];

  it("đi từ chủ đề xuống mọi tầng, giữ thứ tự đầu vào", () => {
    expect(idsOf(onBoardTree(stickies, tasks))).toEqual([[3, 1, 2], [30, 10, 20]]);
  });

  it("xoá một mắt xích thì mọi thứ bên dưới khỏi bảng", () => {
    expect(idsOf(onBoardTree(stickies, [task(30, 3), task(10, 1, "x"), task(20, 2)]))).toEqual([[1], []]);
    expect(idsOf(onBoardTree([child(3, 20), topic(1), child(2, 10, "x")], tasks))).toEqual([[1], [10]]);
    expect(idsOf(onBoardTree([child(3, 20), topic(1, "x"), child(2, 10)], tasks))).toEqual([[], []]);
  });

  it("dữ liệu hỏng có vòng không nối tới chủ đề nào: không hiện, không chạy mãi", () => {
    expect(idsOf(onBoardTree([topic(1), child(2, 30), child(3, 20)], [task(10, 1), task(20, 2), task(30, 3)]))).toEqual([[1], [10]]);
  });
});

describe("157 lineageOf: đi ngược lên sticky chủ đề", () => {
  const find = <T extends { id: number }>(rows: T[]) => (id: number) => rows.find((r) => r.id === id) ?? null;
  const stickies = [topic(1), child(2, 10), child(3, 20, "x")];
  const tasks = [task(10, 1), task(20, 2)];

  it("trả đường đi từ gần đến xa, kể cả hàng đã xoá", () => {
    expect(lineageOf(3, find(stickies), find(tasks))).toEqual({ stickies: [stickies[2], stickies[1], stickies[0]], tasks: [tasks[1], tasks[0]] });
    expect(lineageOf(1, find(stickies), find(tasks))).toEqual({ stickies: [stickies[0]], tasks: [] });
  });

  it("thiếu mắt xích → null; có vòng → ném, không chạy mãi", () => {
    expect(lineageOf(9, find(stickies), find(tasks))).toBeNull();
    expect(lineageOf(2, find([child(2, 99)]), find(tasks))).toBeNull();
    expect(() => lineageOf(2, find([child(2, 30), child(3, 20)]), find([task(20, 2), task(30, 3)]))).toThrow(/vòng/);
  });
});
