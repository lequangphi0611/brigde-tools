import { describe, expect, it } from "vitest";
import type { BoardDto, StickyDto } from "./api.ts";
import { isLayoutApplied, isSpotApplied, withLayout, withQueued, withSpot } from "./spot-logic.ts";

const sticky = (id: number, spot: StickyDto["spot"] = null): StickyDto => ({ id, name: `S${id}`, color: 1, parent: null, position: id, spot, doneCount: 0, tasks: [] });
const board = (layout: BoardDto["layout"], stickies: StickyDto[]): BoardDto => ({ layout, stickies, today: { day: "2026-01-01", items: [], previous: null }, plan: { day: "2026-01-02", items: [] }, signals: [] });
const spots = (b: BoardDto) => b.stickies.map((s) => s.spot);

describe("toạ độ áp lên bảng (159)", () => {
  it("dời một sticky: sticky khác giữ nguyên", () => {
    const next = withSpot(board("free", [sticky(1, { x: 0, y: 0 }), sticky(2, { x: 300, y: 0 })]), 2, { x: 5, y: 6 });
    expect(spots(next)).toEqual([{ x: 0, y: 0 }, { x: 5, y: 6 }]);
  });

  it("xếp gọn giữ mọi toạ độ", () => {
    const next = withLayout(board("free", [sticky(1, { x: 9, y: 9 })]), { layout: "grid" });
    expect(next.layout).toBe("grid");
    expect(spots(next)).toEqual([{ x: 9, y: 9 }]);
  });

  it("sang tự do kèm chỗ: ghi đè chỗ của sticky được nhắc, sticky khác giữ chỗ cũ", () => {
    const next = withLayout(board("grid", [sticky(1, { x: 9, y: 9 }), sticky(2, { x: 7, y: 7 })]), { layout: "free", spots: [{ stickyId: 1, x: 1, y: 2 }] });
    expect(next.layout).toBe("free");
    expect(spots(next)).toEqual([{ x: 1, y: 2 }, { x: 7, y: 7 }]);
  });

  it("các lệnh đang chờ áp theo đúng thứ tự", () => {
    const next = withQueued(board("grid", [sticky(1), sticky(2)]), [
      { kind: "layout", id: 1, command: { layout: "free", spots: [{ stickyId: 1, x: 1, y: 1 }, { stickyId: 2, x: 2, y: 2 }] } },
      { kind: "moves", moves: new Map([[2, { stickyId: 2, name: "S2", spot: { x: 8, y: 8 } }]]) },
      { kind: "layout", id: 2, command: { layout: "grid" } },
    ]);
    expect(next.layout).toBe("grid");
    expect(spots(next)).toEqual([{ x: 1, y: 1 }, { x: 8, y: 8 }]);
  });

  it("không có lệnh chờ thì trả đúng bảng cũ", () => {
    const b = board("free", [sticky(1)]);
    expect(withQueued(b, [])).toBe(b);
  });

  it("đọc lại: dời đã lưu khi bảng còn tự do và đúng chỗ", () => {
    const at = { x: 1, y: 2 };
    expect(isSpotApplied(board("free", [sticky(1, at)]), 1, at)).toBe(true);
    expect(isSpotApplied(board("grid", [sticky(1, at)]), 1, at)).toBe(false);
    expect(isSpotApplied(board("free", [sticky(1, { x: 0, y: 2 })]), 1, at)).toBe(false);
  });

  it("đọc lại: đổi kiểu bảng đã lưu khi đúng kiểu và đúng mọi chỗ còn thấy trong bảng", () => {
    const command = { layout: "free", spots: [{ stickyId: 1, x: 1, y: 1 }, { stickyId: 99, x: 0, y: 0 }] } as const;
    expect(isLayoutApplied(board("free", [sticky(1, { x: 1, y: 1 })]), command)).toBe(true);
    expect(isLayoutApplied(board("free", [sticky(1, { x: 3, y: 1 })]), command)).toBe(false);
    expect(isLayoutApplied(board("grid", [sticky(1, { x: 1, y: 1 })]), command)).toBe(false);
    expect(isLayoutApplied(board("grid", []), { layout: "grid" })).toBe(true);
  });
});
