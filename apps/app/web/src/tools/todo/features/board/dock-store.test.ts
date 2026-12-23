import { describe, expect, it } from "vitest";
import { createDockStore } from "./dock-store.ts";

describe("dock store (146)", () => {
  it("lỗi của bảng: câu mới thay câu cũ, đóng thì mất", () => {
    const dock = createDockStore();
    dock.report("một");
    dock.report("hai");
    expect(dock.snapshot().boardError).toBe("hai");
    dock.report(null);
    expect(dock.snapshot().boardError).toBeNull();
  });

  it("bỏ hết khi đổi người: đời mới, lượt gửi cũ nhận ra", () => {
    const dock = createDockStore();
    dock.report("x");
    const epoch = dock.epoch();
    dock.reset();
    expect(dock.snapshot().boardError).toBeNull();
    expect(dock.epoch()).not.toBe(epoch);
  });

  it("ngăn xếp hoàn tác: xoá lại cùng thứ thì không thành hai mục; bỏ mục nào chỉ mất mục đó", () => {
    const dock = createDockStore();
    const a = { kind: "task", id: 1, title: "A" } as const;
    const c = { kind: "task", id: 3, title: "C" } as const;
    const s = { kind: "sticky", id: 1, name: "S", openCount: 2 } as const;
    for (const item of [a, c, s, a]) dock.deleted(item);
    expect(dock.snapshot().undo).toEqual([c, s, a]);
    dock.remove(s);
    expect(dock.snapshot().undo).toEqual([c, a]);
  });

  it("lỗi hoàn tác và lỗi của bảng không đứng cùng lúc; xoá thêm hay đóng mục thì câu cũ mất", () => {
    const dock = createDockStore();
    const a = { kind: "task", id: 1, title: "A" } as const;
    dock.deleted(a);
    dock.report("bảng");
    dock.undoFailed("hoàn tác");
    expect(dock.snapshot()).toMatchObject({ boardError: null, undoError: "hoàn tác" });
    dock.report("bảng");
    expect(dock.snapshot().undoError).toBeNull();
    dock.undoFailed("hoàn tác");
    dock.deleted({ kind: "task", id: 2, title: "B" });
    expect(dock.snapshot().undoError).toBeNull();
    dock.undoFailed("hoàn tác");
    dock.remove(a);
    expect(dock.snapshot().undoError).toBeNull();
  });
});
